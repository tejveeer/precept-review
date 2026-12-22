-- Each precept now has one wording, which applies to its whole history. See BRIEF.md section 4.
--
-- Until now a change of meaning ended one version and started another, so a week could list the
-- same precept twice. This joins those versions, keeping every review, and allows only one each.

-- The latest wording is kept. A version cancelled before it began counts only if there is no other.
create temporary table merging on commit drop as
select
  v.id,
  first_value(v.id) over latest as kept_id,
  row_number() over latest as place
from public.precept_versions v
window latest as (
  partition by v.precept_id
  order by (v.retired_on is not distinct from v.effective_from and v.retired_on is not null),
    v.effective_from desc nulls last
);

-- Versions never overlapped, so no day has two reviews to choose between. If one did, the unique
-- constraint on assessments would stop this migration rather than lose a review.
update public.assessments a set version_id = m.kept_id
  from merging m where m.id = a.version_id and m.id <> m.kept_id;

alter table public.precept_versions drop constraint precept_versions_no_overlap;

-- The precept applied from its first version's first day to its last version's last day.
update public.precept_versions v
  set effective_from = whole.effective_from, retired_on = whole.retired_on
  from (
    select m.kept_id,
      case when bool_or(o.effective_from is null) then null else min(o.effective_from) end
        as effective_from,
      case when bool_or(o.retired_on is null) then null else max(o.retired_on) end as retired_on
    from merging m
    join public.precept_versions o on o.id = m.id
    group by m.kept_id
    having count(*) > 1
  ) whole
  where v.id = whole.kept_id;

delete from public.precept_versions v using merging m where m.id = v.id and m.id <> m.kept_id;

-- There are no start or end dates to choose any more, so what was due to start or end later does
-- so now. A removed precept keeps its last reviewed day.
update public.precept_versions v
  set effective_from = least(v.effective_from, today.date),
    retired_on = case when v.retired_on > today.date then greatest(
      today.date,
      (select max(a.date) + 1 from public.assessments a where a.version_id = v.id)
    ) else v.retired_on end
  from public.profiles p,
    lateral (select (now() at time zone p.timezone)::date as date) today
  where p.user_id = v.user_id
    and (v.effective_from > today.date or v.retired_on > today.date);

alter table public.precept_versions
  add constraint precept_versions_one_each unique (precept_id, user_id);
drop index public.precept_versions_precept;

-- Saves a plan made by planChanges in packages/core, all of it or none of it.
--
-- Operations, by type:
--   create  { title, boundary, effective_from }
--   update  { version_id, title, boundary, expected }
--   retire  { version_id, retired_on, expected }
--   restore { version_id, title, boundary, expected }
-- `expected` is the precept as the user saw it: { title, boundary, effective_from, retired_on }.
create or replace function public.change_precepts(operations jsonb)
returns setof public.precept_versions
language plpgsql security invoker set search_path = '' as $$
declare
  op record;
  version public.precept_versions;
  new_id uuid;
  taken text;
begin
  perform private.begin_save();
  if operations is null or jsonb_typeof(operations) <> 'array' then
    perform private.fail('invalid_request');
  end if;

  -- Check every precept before changing any, so two operations cannot hide a conflict.
  for op in
    select * from jsonb_to_recordset(operations) as o (type text, version_id uuid, expected jsonb)
  loop
    if op.type is null or op.type not in ('create', 'update', 'retire', 'restore') then
      perform private.fail('invalid_request');
    end if;
    continue when op.type = 'create';
    select * into version from public.precept_versions v
      where v.id = op.version_id and v.user_id = auth.uid();
    if version.id is null
      or (version.retired_on is not null) <> (op.type = 'restore')
      or version.title is distinct from op.expected ->> 'title'
      or version.boundary is distinct from op.expected ->> 'boundary'
      or version.effective_from is distinct from (op.expected ->> 'effective_from')::date
      or version.retired_on is distinct from (op.expected ->> 'retired_on')::date
    then
      perform private.fail('stale');
    end if;
  end loop;

  for op in
    select * from jsonb_to_recordset(operations) as o (
      type text,
      version_id uuid,
      title text,
      boundary text,
      effective_from date,
      retired_on date
    )
  loop
    if op.type = 'create' then
      if op.effective_from is null then
        perform private.fail('invalid_request');
      end if;
      insert into public.precepts (position)
        select coalesce(max(p.position), 0) + 1 from public.precepts p where p.user_id = auth.uid()
        returning id into new_id;
      insert into public.precept_versions (precept_id, title, boundary, effective_from)
        values (new_id, private.clean(op.title), private.clean(op.boundary), op.effective_from);
      continue;
    end if;

    select * into version from public.precept_versions v
      where v.id = op.version_id and v.user_id = auth.uid();
    if (version.retired_on is not null) <> (op.type = 'restore') then
      -- An earlier operation in this request already removed it or brought it back.
      perform private.fail('invalid_request');
    end if;

    if op.type = 'retire' then
      if op.retired_on is null or op.retired_on < version.effective_from then
        perform private.fail('invalid_request');
      end if;
      -- Covers reviews saved after the plan was made.
      if exists (
        select from public.assessments a
        where a.version_id = version.id and a.date >= op.retired_on
      ) then
        perform private.fail('stale');
      end if;
      update public.precept_versions v set retired_on = op.retired_on where v.id = version.id;
    else
      update public.precept_versions v
        set title = private.clean(op.title), boundary = private.clean(op.boundary),
          retired_on = null
        where v.id = version.id;
    end if;
  end loop;

  -- Removed precepts may share a title with current ones.
  select min(v.title) into taken
    from public.precept_versions v
    where v.user_id = auth.uid() and v.retired_on is null
    group by lower(v.title)
    having count(*) > 1
    limit 1;
  if taken is not null then
    perform private.fail('title_taken', jsonb_build_object('title', taken));
  end if;

  return query select * from public.precept_versions v where v.user_id = auth.uid();
end $$;

-- Saves the order of the Precepts list. The list must name every current precept exactly once.
create or replace function public.reorder_precepts(precept_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  current_ids uuid[];
begin
  perform private.begin_save();
  select array_agg(v.precept_id order by v.precept_id) into current_ids
    from public.precept_versions v
    where v.user_id = auth.uid() and v.retired_on is null;
  if current_ids is distinct from (select array_agg(i order by i) from unnest(precept_ids) i) then
    perform private.fail('stale');
  end if;
  update public.precepts p set position = o.position
    from unnest(precept_ids) with ordinality o (id, position)
    where p.id = o.id and p.user_id = auth.uid() and p.position <> o.position;
end $$;
