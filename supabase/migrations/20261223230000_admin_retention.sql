-- Retention on the admin page. As before, and each day also says how many people reviewed the day
-- before, and how many of those came back: "retained" means saving a review on both days.
create or replace function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  zone text;
  today date;
begin
  perform private.require_admin();
  select timezone into zone from public.profiles where user_id = auth.uid();
  zone := coalesce(zone, 'UTC');
  today := (now() at time zone zone)::date;
  return jsonb_build_object(
    'initial_password', (select is_initial from private.admin_password),
    'database_bytes', pg_database_size(current_database()),
    'accounts', (select count(*) from auth.users),
    'set_up', (
      select count(*) from public.profiles p
      where exists (select from public.precepts r where r.user_id = p.user_id)
    ),
    'reviewed_this_week', (
      select count(distinct user_id) from public.assessments
      where (created_at at time zone zone)::date > today - 7
    ),
    'days', (
      select jsonb_agg(
        jsonb_build_object(
          'date', d.day,
          'new_accounts', (
            select count(*) from auth.users u where (u.created_at at time zone zone)::date = d.day
          ),
          'people', a.people,
          'people_before', b.people_before,
          'retained', b.retained,
          'assessments', a.assessments
        ) order by d.day desc
      )
      from (select today - n as day from generate_series(0, 13) n) d
      cross join lateral (
        select count(distinct user_id) as people, count(*) as assessments
        from public.assessments where (created_at at time zone zone)::date = d.day
      ) a
      cross join lateral (
        select count(*) as people_before, count(*) filter (
          where exists (
            select from public.assessments n
            where n.user_id = y.user_id and (n.created_at at time zone zone)::date = d.day
          )
        ) as retained
        from (
          select distinct user_id from public.assessments
          where (created_at at time zone zone)::date = d.day - 1
        ) y
      ) b
    ),
    'errors', (
      select coalesce(jsonb_agg(to_jsonb(e) order by e.last_at desc), '[]')
      from (
        select code, place, build, sum(count) as count, max(last_at) as last_at
        from private.app_errors where last_at > now() - interval '14 days'
        group by code, place, build order by max(last_at) desc limit 20
      ) e
    )
  );
end $$;
