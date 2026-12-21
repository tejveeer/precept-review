-- Tables, privacy rules and save functions. See BRIEF.md sections 3 and 4.
--
-- packages/core decides what a change means. The functions here save it in one transaction and
-- refuse anything that would break history, whatever the caller sends.

create schema if not exists extensions;
create extension if not exists btree_gist with schema extensions;

-- Helpers. This schema is not exposed by the API.
create schema private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.assessment_status as enum ('stable', 'fragile', 'breached');

-- Tables ------------------------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  timezone text not null,
  created_at timestamptz not null default now()
);

create table public.precepts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  position integer not null,
  created_at timestamptz not null default now(),
  unique (id, user_id)
);
create index precepts_user_id on public.precepts (user_id);

create table public.precept_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  precept_id uuid not null,
  title text not null check (title ~ '\S' and char_length(title) <= 120),
  boundary text check (boundary ~ '\S' and char_length(boundary) <= 500),
  -- First day it applies; null means always.
  effective_from date check (effective_from between '0001-01-01' and '9999-12-31'),
  -- First day it no longer applies; null means still open.
  retired_on date check (retired_on between '0001-01-01' and '9999-12-31'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  -- Including user_id means a row can never point at another user's row.
  foreign key (precept_id, user_id) references public.precepts (id, user_id) on delete cascade,
  -- Equal dates mean it was cancelled before it began.
  constraint precept_versions_dates check (retired_on >= effective_from),
  constraint precept_versions_no_overlap exclude using gist (
    precept_id with =,
    daterange(effective_from, retired_on, '[)') with &&
  )
);
create index precept_versions_user_id on public.precept_versions (user_id);
create index precept_versions_precept on public.precept_versions (precept_id, user_id);

create table public.assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  version_id uuid not null,
  date date not null check (date between '0001-01-01' and '9999-12-31'),
  status public.assessment_status not null,
  observation text check (observation ~ '\S' and char_length(observation) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (version_id, date),
  foreign key (version_id, user_id) references public.precept_versions (id, user_id)
    on delete cascade
);
create index assessments_user_date on public.assessments (user_id, date);
create index assessments_version on public.assessments (version_id, user_id);

-- Triggers ----------------------------------------------------------------------------------------

create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger touch before update on public.precept_versions
  for each row execute function private.touch();
create trigger touch before update on public.assessments
  for each row execute function private.touch();

create function private.check_timezone() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select from pg_catalog.pg_timezone_names where name = new.timezone) then
    raise exception 'invalid_timezone';
  end if;
  return new;
end $$;

create trigger check_timezone before insert or update of timezone on public.profiles
  for each row execute function private.check_timezone();

-- Privacy -----------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.precepts enable row level security;
alter table public.precept_versions enable row level security;
alter table public.assessments enable row level security;

create policy own_rows on public.profiles for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on public.precepts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on public.precept_versions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy own_rows on public.assessments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Nobody signed out gets anything. Users cannot delete rows: history is only removed with the
-- account, which cascades from auth.users.
revoke all on public.profiles, public.precepts, public.precept_versions, public.assessments
  from public, anon, authenticated;
grant select, insert, update
  on public.profiles, public.precepts, public.precept_versions, public.assessments
  to authenticated;

-- Helpers -----------------------------------------------------------------------------------------

-- Trims text and turns blank text into null.
create function private.clean(value text) returns text
language sql immutable set search_path = '' as $$
  select nullif(regexp_replace(value, '^\s+|\s+$', '', 'g'), '')
$$;

-- Raises an error the app can recognise: a fixed code, with specifics in the detail.
create function private.fail(code text, detail jsonb default '{}') returns void
language plpgsql set search_path = '' as $$
begin
  raise exception using message = code, detail = detail::text;
end $$;

-- Makes a user's saves run one at a time, and returns today's date in their time zone.
create function private.begin_save() returns date
language plpgsql set search_path = '' as $$
declare
  zone text;
begin
  if auth.uid() is null then
    perform private.fail('not_signed_in');
  end if;
  select timezone into zone from public.profiles where user_id = auth.uid() for update;
  if zone is null then
    perform private.fail('profile_missing');
  end if;
  return (now() at time zone zone)::date;
end $$;

-- Save functions ----------------------------------------------------------------------------------
-- All run as the caller, so the privacy rules above still apply inside them.

-- Saves one day's review. Each entry carries what the user saw when they started, and nothing is
-- saved if any of it has changed since. Returns every assessment for that day.
--
-- Entry: { version_id, status, observation, expected_status, expected_observation }
create function public.save_day(day date, entries jsonb) returns setof public.assessments
language plpgsql security invoker set search_path = '' as $$
declare
  today date := private.begin_save();
  entry record;
  version public.precept_versions;
  saved public.assessments;
  changed uuid[] := '{}'::uuid[];
begin
  if day is null or entries is null or jsonb_typeof(entries) <> 'array' then
    perform private.fail('invalid_request');
  end if;
  if day > today then
    perform private.fail('future_day');
  end if;

  for entry in
    select * from jsonb_to_recordset(entries) as e (
      version_id uuid,
      status public.assessment_status,
      observation text,
      expected_status public.assessment_status,
      expected_observation text
    )
  loop
    select * into version from public.precept_versions v
      where v.id = entry.version_id and v.user_id = auth.uid();
    if version.id is null then
      perform private.fail('stale');
    end if;
    if entry.status is null then
      perform private.fail('status_missing', jsonb_build_object('version_id', version.id));
    end if;

    select * into saved from public.assessments a
      where a.version_id = version.id and a.date = day;
    if saved.status is distinct from entry.expected_status
      or saved.observation is distinct from private.clean(entry.expected_observation)
    then
      changed := changed || version.id;
    elsif saved.id is not null then
      update public.assessments a
        set status = entry.status, observation = private.clean(entry.observation)
        where a.id = saved.id;
    elsif day < version.effective_from or day >= version.retired_on then
      perform private.fail('not_in_effect', jsonb_build_object('version_id', version.id));
    else
      insert into public.assessments (version_id, date, status, observation)
        values (version.id, day, entry.status, private.clean(entry.observation));
    end if;
  end loop;

  if cardinality(changed) > 0 then
    perform private.fail('changed_elsewhere', jsonb_build_object('version_ids', to_jsonb(changed)));
  end if;
  return query select * from public.assessments a where a.user_id = auth.uid() and a.date = day;
end $$;

-- Saves a plan made by planChanges in packages/core, all of it or none of it.
--
-- Operations, by type:
--   create  { title, boundary, effective_from }
--   update  { version_id, title, boundary, expected }
--   replace { version_id, title, boundary, effective_from, move_assessments, expected }
--   retire  { version_id, retired_on, expected }
--   cancel  { version_id, reopen_version_id, expected }
-- `expected` is the version as the user saw it: { title, boundary, effective_from, retired_on }.
create function public.change_precepts(operations jsonb) returns setof public.precept_versions
language plpgsql security invoker set search_path = '' as $$
declare
  today date := private.begin_save();
  op record;
  version public.precept_versions;
  new_id uuid;
  touched uuid[] := '{}'::uuid[];
  taken text;
begin
  if operations is null or jsonb_typeof(operations) <> 'array' then
    perform private.fail('invalid_request');
  end if;

  -- Check every version before changing any, so two operations cannot hide a conflict.
  for op in
    select * from jsonb_to_recordset(operations) as o (type text, version_id uuid, expected jsonb)
  loop
    if op.type is null or op.type not in ('create', 'update', 'replace', 'retire', 'cancel') then
      perform private.fail('invalid_request');
    end if;
    continue when op.type = 'create';
    select * into version from public.precept_versions v
      where v.id = op.version_id and v.user_id = auth.uid();
    if version.id is null
      or version.retired_on is not null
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
      retired_on date,
      move_assessments boolean,
      reopen_version_id uuid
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
        values (new_id, private.clean(op.title), private.clean(op.boundary), op.effective_from)
        returning id into new_id;
      touched := touched || new_id;
      continue;
    end if;

    select * into version from public.precept_versions v
      where v.id = op.version_id and v.user_id = auth.uid();
    if version.retired_on is not null then
      -- An earlier operation in this request already ended it.
      perform private.fail('invalid_request');
    end if;

    if op.type = 'update' then
      update public.precept_versions v
        set title = private.clean(op.title), boundary = private.clean(op.boundary)
        where v.id = version.id;
      touched := touched || version.id;

    elsif op.type = 'replace' then
      if op.effective_from is null or op.effective_from <= version.effective_from then
        perform private.fail('invalid_request');
      end if;
      update public.precept_versions v set retired_on = op.effective_from where v.id = version.id;
      insert into public.precept_versions (precept_id, title, boundary, effective_from)
        values (
          version.precept_id, private.clean(op.title), private.clean(op.boundary), op.effective_from
        )
        returning id into new_id;
      touched := touched || new_id;
      if op.move_assessments then
        update public.assessments a set version_id = new_id
          where a.version_id = version.id and a.date >= op.effective_from;
      end if;

    elsif op.type = 'retire' then
      if op.retired_on is null or op.retired_on < version.effective_from then
        perform private.fail('invalid_request');
      end if;
      update public.precept_versions v set retired_on = op.retired_on where v.id = version.id;

    else
      -- Cancel a version before it starts. Stale if it started while the page was open.
      if version.effective_from is null or version.effective_from <= today then
        perform private.fail('stale');
      end if;
      update public.precept_versions v
        set retired_on = version.effective_from where v.id = version.id;
      if op.reopen_version_id is not null then
        update public.precept_versions v set retired_on = null
          where v.id = op.reopen_version_id
            and v.precept_id = version.precept_id
            and v.id <> version.id
            and v.retired_on = version.effective_from;
        if not found then
          perform private.fail('stale');
        end if;
        touched := touched || op.reopen_version_id;
      end if;
    end if;

    -- Covers assessments saved after the user was asked about them.
    if exists (
      select from public.assessments a
      join public.precept_versions v on v.id = a.version_id
      where a.version_id = version.id and a.date >= v.retired_on
    ) then
      perform private.fail('stale');
    end if;
  end loop;

  select v.title into taken
    from public.precept_versions v
    join public.precept_versions other
      on other.user_id = v.user_id
      and other.id <> v.id
      and lower(other.title) = lower(v.title)
      and daterange(other.effective_from, other.retired_on, '[)')
        && daterange(v.effective_from, v.retired_on, '[)')
    where v.id = any (touched)
    limit 1;
  if taken is not null then
    perform private.fail('title_taken', jsonb_build_object('title', taken));
  end if;

  return query select * from public.precept_versions v where v.user_id = auth.uid();
end $$;

-- Saves the order of the Precepts list. The list must name every current precept exactly once.
create function public.reorder_precepts(precept_ids uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  today date := private.begin_save();
  current_ids uuid[];
begin
  select array_agg(distinct v.precept_id order by v.precept_id) into current_ids
    from public.precept_versions v
    where v.user_id = auth.uid()
      and (v.retired_on is null or v.retired_on > today)
      and v.retired_on is distinct from v.effective_from;
  if current_ids is distinct from (select array_agg(i order by i) from unnest(precept_ids) i) then
    perform private.fail('stale');
  end if;
  update public.precepts p set position = o.position
    from unnest(precept_ids) with ordinality o (id, position)
    where p.id = o.id and p.user_id = auth.uid() and p.position <> o.position;
end $$;

revoke all on all functions in schema private from public, anon;
grant execute on all functions in schema private to authenticated;
revoke all on function
  public.save_day(date, jsonb),
  public.change_precepts(jsonb),
  public.reorder_precepts(uuid[])
  from public, anon;
grant execute on function
  public.save_day(date, jsonb),
  public.change_precepts(jsonb),
  public.reorder_precepts(uuid[])
  to authenticated;
