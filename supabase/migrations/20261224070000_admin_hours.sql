-- The last 24 hours on the admin page, oldest first and ending with the current one, which is still
-- going. The page shows them in the time zone of whoever is looking.
create function public.admin_hours() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  current_hour timestamptz := date_trunc('hour', now(), 'UTC');
begin
  perform private.require_admin();
  return (
    select jsonb_agg(
      jsonb_build_object(
        'at', h.at,
        'visits', coalesce(
          (select c.count from private.landing_counts c where c.hour = h.at and c.event = 'visit'), 0
        ),
        'starts', coalesce(
          (select c.count from private.landing_counts c where c.hour = h.at and c.event = 'start'), 0
        ),
        'new_accounts', (
          select count(*) from auth.users u
          where u.created_at >= h.at and u.created_at < h.at + interval '1 hour'
        )
      ) order by h.at
    )
    from (select current_hour - n * interval '1 hour' as at from generate_series(0, 23) n) h
  );
end $$;

revoke all on function public.admin_hours() from public, anon, authenticated;
grant execute on function public.admin_hours() to authenticated;
