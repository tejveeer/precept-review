-- The admin password can be any length. It only cannot be empty.
--
-- bcrypt reads just the first 72 bytes, so the password is put through SHA-256 first. That way all
-- of a long password counts.

create or replace function private.admin_password_allowed(password text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(password <> '', false)
$$;

create function private.crypt_admin_password(password text, salt text) returns text
language sql stable set search_path = '' as $$
  select extensions.crypt(encode(sha256(convert_to(password, 'UTF8')), 'base64'), salt)
$$;
revoke all on function private.crypt_admin_password(text, text) from public, anon, authenticated;

create or replace function private.set_initial_admin_password(password text) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.admin_password_allowed(password) then
    raise exception 'invalid_password';
  end if;
  insert into private.admin_password (hash, is_initial)
    values (private.crypt_admin_password(password, extensions.gen_salt('bf', 12)), true)
    on conflict do nothing;
end $$;

-- As before, apart from how the password is compared.
create or replace function private.check_admin_password(password text) returns text
language plpgsql set search_path = '' as $$
declare
  me uuid := auth.uid();
  stored text;
  used integer;
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  select hash into stored from private.admin_password;
  if stored is null then
    return 'not_set';
  end if;
  -- Counted before checking, and the row stays locked, so attempts at the same time all count.
  insert into private.admin_attempts as a (user_id, attempts) values (me, 1)
    on conflict (user_id) do update set
      attempts = case when a.since < now() - interval '15 minutes' then 1 else a.attempts + 1 end,
      since = case when a.since < now() - interval '15 minutes' then now() else a.since end
    returning attempts into used;
  if used > 5 then
    return 'wait';
  end if;
  if password is null or private.crypt_admin_password(password, stored) <> stored then
    return 'wrong';
  end if;
  delete from private.admin_attempts where user_id = me;
  return 'ok';
end $$;

-- As before, apart from how the new password is stored.
create or replace function public.admin_change_password(current_password text, new_password text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  result text;
begin
  perform private.require_admin();
  if not private.admin_password_allowed(new_password) then
    raise exception 'invalid_password';
  end if;
  result := private.check_admin_password(current_password);
  if result = 'ok' then
    update private.admin_password set
      hash = private.crypt_admin_password(new_password, extensions.gen_salt('bf', 12)),
      is_initial = false,
      changed_at = now()
      where id;
    delete from private.admin_sessions where session_id <> private.session_id();
  end if;
  return result;
end $$;
