-- Google sign-in and the first run. See BRIEF.md section 5.

-- Google sends a name and photo with every sign-in. Keep only what identifies the account.
create function private.keep_basic_identity() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'users' then
    new.raw_user_meta_data := (
      select coalesce(jsonb_object_agg(key, value), '{}')
      from jsonb_each(new.raw_user_meta_data)
      where key in ('iss', 'sub', 'provider_id', 'email', 'email_verified', 'phone_verified')
    );
  else
    new.identity_data := (
      select coalesce(jsonb_object_agg(key, value), '{}')
      from jsonb_each(new.identity_data)
      where key in ('iss', 'sub', 'provider_id', 'email', 'email_verified', 'phone_verified')
    );
  end if;
  return new;
end $$;
revoke all on function private.keep_basic_identity() from public, anon, authenticated;

create trigger keep_basic_identity before insert or update on auth.users
  for each row execute function private.keep_basic_identity();
create trigger keep_basic_identity before insert or update on auth.identities
  for each row execute function private.keep_basic_identity();

-- Time zones a profile can use, for the picker.
create function public.time_zones() returns setof text
language sql stable security invoker set search_path = '' as $$
  select name from pg_catalog.pg_timezone_names
  where name = 'UTC' or name ~ '^(Africa|America|Antarctica|Arctic|Asia|Atlantic|Australia|Europe|Indian|Pacific)/'
  order by name
$$;
revoke all on function public.time_zones() from public, anon;
grant execute on function public.time_zones() to authenticated;
