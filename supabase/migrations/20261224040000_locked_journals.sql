-- Locked journals. See BRIEF.md section 8.
--
-- People can choose to lock what they write, on their own device, with a key the server never gets.
-- packages/core/src/journal-lock.ts does the locking. Here is only where the locked text goes.
--
-- The app that is open while this is applied keeps working: nothing changes until someone locks.

-- Changes every time a journal is locked with another key. Null while it is readable. It is only a
-- name for that lock, made up at random, and says nothing about the key.
alter table public.profiles add column journal_lock uuid;

-- A row holds either readable text or locked text, never both.
alter table public.precept_versions
  add column locked text,
  alter column title drop not null,
  add constraint precept_versions_locked check (
    case when locked is null then title is not null
    else title is null and boundary is null and char_length(locked) <= 22000
      and locked ~ '^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$' end
  );

alter table public.assessments
  add column locked text,
  alter column status drop not null,
  add constraint assessments_locked check (
    case when locked is null then status is not null
    else status is null and observation is null and char_length(locked) <= 22000
      and locked ~ '^v1\.[A-Za-z0-9+/=]+\.[A-Za-z0-9+/=]+$' end
  );

-- Refuses readable text in a locked journal, such as from a page left open on another device, and
-- locked text in a readable one.
create function private.check_journal_lock() returns trigger
language plpgsql set search_path = '' as $$
declare
  readable boolean :=
    new.locked is null or to_jsonb(new) ->> 'title' is not null
    or to_jsonb(new) ->> 'status' is not null;
begin
  if readable = exists (
    select from public.profiles p where p.user_id = new.user_id and p.journal_lock is not null
  ) then
    perform private.fail(
      case when readable then 'journal_locked' else 'journal_not_locked' end
    );
  end if;
  return new;
end $$;

create trigger check_journal_lock before insert or update on public.precept_versions
  for each row execute function private.check_journal_lock();
create trigger check_journal_lock before insert or update on public.assessments
  for each row execute function private.check_journal_lock();

-- As begin_save, and refuses a device that still uses an earlier key.
create function private.begin_locked_save(lock uuid) returns date
language plpgsql set search_path = '' as $$
declare
  today date := private.begin_save();
begin
  if lock is null or not exists (
    select from public.profiles p where p.user_id = auth.uid() and p.journal_lock = lock
  ) then
    perform private.fail('lock_changed');
  end if;
  return today;
end $$;

-- As save_day, for a locked journal. Whether a status is missing is for the app to check.
--
-- Entry: { version_id, locked, expected_locked }
create function public.save_locked_day(day date, lock uuid, entries jsonb)
returns setof public.assessments
language plpgsql security invoker set search_path = '' as $$
declare
  today date := private.begin_locked_save(lock);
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
      version_id uuid, locked text, expected_locked text
    )
  loop
    if entry.locked is null then
      perform private.fail('invalid_request');
    end if;
    select * into version from public.precept_versions v
      where v.id = entry.version_id and v.user_id = auth.uid();
    if version.id is null then
      perform private.fail('stale');
    end if;

    select * into saved from public.assessments a
      where a.version_id = version.id and a.date = day;
    if saved.locked is distinct from entry.expected_locked then
      changed := changed || version.id;
    elsif saved.id is not null then
      update public.assessments a set locked = entry.locked where a.id = saved.id;
    elsif day < version.effective_from or day >= version.retired_on then
      perform private.fail('not_in_effect', jsonb_build_object('version_id', version.id));
    else
      insert into public.assessments (version_id, date, locked)
        values (version.id, day, entry.locked);
    end if;
  end loop;

  if cardinality(changed) > 0 then
    perform private.fail('changed_elsewhere', jsonb_build_object('version_ids', to_jsonb(changed)));
  end if;
  return query select * from public.assessments a where a.user_id = auth.uid() and a.date = day;
end $$;

-- As change_precepts, for a locked journal. Titles used twice are for the app to check.
--
-- Operations, by type:
--   create  { precept_id, locked, effective_from }
--   update  { version_id, locked, expected }
--   retire  { version_id, retired_on, expected }
--   restore { version_id, locked, expected }
-- The app chooses a new precept's id, because the text is locked to it.
-- `expected` is the precept as the user saw it: { locked, effective_from, retired_on }.
create function public.change_locked_precepts(lock uuid, operations jsonb)
returns setof public.precept_versions
language plpgsql security invoker set search_path = '' as $$
declare
  op record;
  version public.precept_versions;
begin
  perform private.begin_locked_save(lock);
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
      or version.locked is distinct from op.expected ->> 'locked'
      or version.effective_from is distinct from (op.expected ->> 'effective_from')::date
      or version.retired_on is distinct from (op.expected ->> 'retired_on')::date
    then
      perform private.fail('stale');
    end if;
  end loop;

  for op in
    select * from jsonb_to_recordset(operations) as o (
      type text,
      precept_id uuid,
      version_id uuid,
      locked text,
      effective_from date,
      retired_on date
    )
  loop
    if op.type <> 'retire' and op.locked is null then
      perform private.fail('invalid_request');
    end if;

    if op.type = 'create' then
      if op.precept_id is null or op.effective_from is null then
        perform private.fail('invalid_request');
      end if;
      insert into public.precepts (id, position)
        select op.precept_id, coalesce(max(p.position), 0) + 1
          from public.precepts p where p.user_id = auth.uid();
      insert into public.precept_versions (precept_id, locked, effective_from)
        values (op.precept_id, op.locked, op.effective_from);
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
        set locked = op.locked, retired_on = null where v.id = version.id;
    end if;
  end loop;

  return query select * from public.precept_versions v where v.user_id = auth.uid();
end $$;

-- Locks a readable journal, locks it with another key, or makes it readable again: all of it or
-- none of it. `lock` is the new lock, null to make it readable. `expected_lock` is the one now.
--
-- Precept: { version_id, title, boundary, locked, expected_updated_at }
-- Review:  { version_id, date, status, observation, locked, expected_updated_at }
-- Every precept and review must be there, unchanged since the app read it. The table rules see that
-- each has only locked text, or only readable text.
create function public.set_journal_lock(
  lock uuid, expected_lock uuid, precepts jsonb, reviews jsonb
) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  replaced bigint;
begin
  perform private.begin_save();
  if lock is not distinct from expected_lock
    or precepts is null or jsonb_typeof(precepts) <> 'array'
    or reviews is null or jsonb_typeof(reviews) <> 'array'
  then
    perform private.fail('invalid_request');
  end if;
  update public.profiles p set journal_lock = lock
    where p.user_id = auth.uid() and p.journal_lock is not distinct from expected_lock;
  if not found then
    perform private.fail('lock_changed');
  end if;

  update public.precept_versions v
    set title = private.clean(n.title), boundary = private.clean(n.boundary), locked = n.locked
    from jsonb_to_recordset(precepts) as n (
      version_id uuid, title text, boundary text, locked text, expected_updated_at timestamptz
    )
    where v.id = n.version_id and v.user_id = auth.uid() and v.updated_at = n.expected_updated_at;
  get diagnostics replaced = row_count;
  if replaced <> (select count(*) from public.precept_versions v where v.user_id = auth.uid()) then
    perform private.fail('stale');
  end if;

  update public.assessments a
    set status = n.status, observation = private.clean(n.observation), locked = n.locked
    from jsonb_to_recordset(reviews) as n (
      version_id uuid,
      date date,
      status public.assessment_status,
      observation text,
      locked text,
      expected_updated_at timestamptz
    )
    where a.version_id = n.version_id and a.date = n.date and a.user_id = auth.uid()
      and a.updated_at = n.expected_updated_at;
  get diagnostics replaced = row_count;
  if replaced <> (select count(*) from public.assessments a where a.user_id = auth.uid()) then
    perform private.fail('stale');
  end if;
end $$;

revoke all on function private.check_journal_lock() from public, anon, authenticated;
revoke all on function
  private.begin_locked_save(uuid),
  public.save_locked_day(date, uuid, jsonb),
  public.change_locked_precepts(uuid, jsonb),
  public.set_journal_lock(uuid, uuid, jsonb, jsonb)
  from public, anon;
grant execute on function
  private.begin_locked_save(uuid),
  public.save_locked_day(date, uuid, jsonb),
  public.change_locked_precepts(uuid, jsonb),
  public.set_journal_lock(uuid, uuid, jsonb, jsonb)
  to authenticated;
