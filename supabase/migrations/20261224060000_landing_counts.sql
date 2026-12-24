-- What happens on the landing page, for the admin page. See BRIEF.md sections 7 and 8.
--
-- Only totals for each hour: nothing here says who visited, or that two visits were the same person.
-- By the hour, not the day, because days on the admin page are in the time zone of whoever is looking.
create table private.landing_counts (
  hour timestamptz not null,
  -- Each is counted once a visit. The parts of the page are in order; reaching one counts the earlier.
  event text not null check (event in (
    'visit',
    'choose', 'record', 'week', 'month', 'questions', 'end',
    'start', 'start_top', 'start_end', 'sign_in', 'source_top', 'source_end', 'demo'
  )),
  count integer not null default 1,
  primary key (hour, event)
);
alter table private.landing_counts enable row level security;
revoke all on private.landing_counts from public, anon, authenticated;

-- Visitors aren't signed in, so this is the one function open to people who are signed out. It needs
-- the key that only apps/app/worker has, and it returns nothing.
create function public.count_landing(key text, events text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_review_key(key);
  delete from private.landing_counts c where c.hour < now() - interval '1 year';
  -- In order, so that two visits at the same moment never wait for each other.
  insert into private.landing_counts as c (hour, event)
    select distinct date_trunc('hour', now(), 'UTC'), e from unnest(events) e order by e
    on conflict on constraint landing_counts_pkey do update set count = c.count + 1;
end $$;

-- The last 14 days, newest first, each with its totals by event.
create function public.admin_landing() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  zone text;
  today date;
begin
  perform private.require_admin();
  select timezone into zone from public.profiles where user_id = auth.uid();
  zone := coalesce(zone, 'UTC');
  today := (now() at time zone zone)::date;
  return (
    select jsonb_agg(
      jsonb_build_object(
        'date', d.day,
        'counts', (
          select coalesce(jsonb_object_agg(t.event, t.total), '{}')
          from (
            select c.event, sum(c.count) as total from private.landing_counts c
            where (c.hour at time zone zone)::date = d.day group by c.event
          ) t
        )
      ) order by d.day desc
    )
    from (select today - n as day from generate_series(0, 13) n) d
  );
end $$;

revoke all on function public.count_landing(text, text[]), public.admin_landing()
  from public, anon, authenticated;
grant execute on function public.count_landing(text, text[]) to anon;
grant execute on function public.admin_landing() to authenticated;
