-- The list of accounts on the admin page: who is using the app and when, never what they write.

-- Enough of an address to tell accounts apart: "ana…@example.org".
create function private.mask_email(email text) returns text
language sql immutable set search_path = '' as $$
  select left(email, case when position('@' in email) > 4 then 3 else 1 end)
    || '…' || substring(email from '@.*$')
$$;
revoke all on function private.mask_email(text) from public, anon, authenticated;

-- The 100 most recently active accounts. Days are in the time zone of whoever is looking.
create function public.admin_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  zone text;
  today date;
begin
  perform private.require_admin();
  select timezone into zone from public.profiles where user_id = auth.uid();
  zone := coalesce(zone, 'UTC');
  today := (now() at time zone zone)::date;
  return (
    select coalesce(jsonb_agg(to_jsonb(l) order by l.last_active_at desc nulls last), '[]')
    from (
      select
        private.mask_email(u.email::text) as email,
        u.created_at as joined_at,
        -- Greatest ignores nulls, such as someone who has not reviewed yet.
        greatest(u.created_at, u.last_sign_in_at, a.last_saved_at) as last_active_at,
        exists (select from public.precepts p where p.user_id = u.id)
          and exists (select from public.profiles p where p.user_id = u.id) as set_up,
        a.days_reviewing
      from auth.users u
      cross join lateral (
        select
          max(updated_at) as last_saved_at,
          count(distinct (created_at at time zone zone)::date)
            filter (where (created_at at time zone zone)::date > today - 14) as days_reviewing
        from public.assessments where user_id = u.id
      ) a
      order by last_active_at desc nulls last
      limit 100
    ) l
  );
end $$;
revoke all on function public.admin_accounts() from public, anon;
grant execute on function public.admin_accounts() to authenticated;
