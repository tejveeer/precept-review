-- Journals that began on a device, before their writer signed in. See BRIEF.md section 5.

-- Adds what a device held to the account that has just signed in there, all of it or none of it.
-- packages/core (planMove) decides what is missing from the account.
--
-- Precept: { precept_id, version_id, title, boundary, locked, effective_from, retired_on }
-- Review:  { version_id, date, status, observation, locked }
-- `lock` is the journal's lock, null while it is readable. The table rules see that each row has only
-- locked text, or only readable text, as the journal does.
--
-- The device keeps its journal until it hears that this worked, so the same one can arrive twice.
-- What is already here stays as it is.
create function public.add_device_journal(lock uuid, precepts jsonb, reviews jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  today date := private.begin_save();
begin
  if precepts is null or jsonb_typeof(precepts) <> 'array'
    or reviews is null or jsonb_typeof(reviews) <> 'array'
  then
    perform private.fail('invalid_request');
  end if;
  if not exists (
    select from public.profiles p
    where p.user_id = auth.uid() and p.journal_lock is not distinct from lock
  ) then
    perform private.fail('lock_changed');
  end if;

  insert into public.precepts (id, position)
    select n.precept_id, last.position + n.place
      from rows from (
        jsonb_to_recordset(precepts) as (precept_id uuid)
      ) with ordinality as n (precept_id, place),
        (select coalesce(max(p.position), 0) as position
          from public.precepts p where p.user_id = auth.uid()) last
    on conflict (id) do nothing;
  insert into public.precept_versions
      (id, precept_id, title, boundary, locked, effective_from, retired_on)
    select n.version_id, n.precept_id, private.clean(n.title), private.clean(n.boundary), n.locked,
        n.effective_from, n.retired_on
      from jsonb_to_recordset(precepts) as n (
        precept_id uuid, version_id uuid, title text, boundary text, locked text,
        effective_from date, retired_on date
      )
    on conflict (id) do nothing;

  -- A precept that both had may have been reviewed on the device before it joined the account.
  update public.precept_versions v set effective_from = earliest.date
    from (
      select n.version_id, min(n.date) as date
        from jsonb_to_recordset(reviews) as n (version_id uuid, date date) group by n.version_id
    ) earliest
    where v.id = earliest.version_id and v.user_id = auth.uid() and v.effective_from > earliest.date;

  if exists (
    select from jsonb_to_recordset(reviews) as n (version_id uuid, date date)
      left join public.precept_versions v on v.id = n.version_id and v.user_id = auth.uid()
      where v.id is null or n.date >= v.retired_on
  ) then
    perform private.fail('stale');
  end if;
  -- The device's time zone can be ahead of the account's, by a little more than a day at most.
  if exists (
    select from jsonb_to_recordset(reviews) as n (date date) where n.date > today + 2
  ) then
    perform private.fail('future_day');
  end if;
  insert into public.assessments (version_id, date, status, observation, locked)
    select n.version_id, n.date, n.status, private.clean(n.observation), n.locked
      from jsonb_to_recordset(reviews) as n (
        version_id uuid, date date, status public.assessment_status, observation text, locked text
      )
    on conflict (version_id, date) do nothing;

  if exists (
    select from public.precept_versions v
      where v.user_id = auth.uid() and v.retired_on is null and v.title is not null
      group by lower(v.title) having count(*) > 1
  ) then
    perform private.fail('title_taken');
  end if;
end $$;

revoke all on function public.add_device_journal(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.add_device_journal(uuid, jsonb, jsonb) to authenticated;

-- The list of time zones says nothing about anyone, and people choose theirs before signing in.
grant execute on function public.time_zones() to anon;
