-- The private admin page. See BRIEF.md section 7, Monitoring.
--
-- It opens for someone who is signed in and also knows the admin password. It shows totals only:
-- nothing here returns an email address, a precept, a status or an observation.

create extension if not exists pgcrypto with schema extensions;

-- Tables ------------------------------------------------------------------------------------------
-- In the private schema, which the API does not expose. Only the functions below use them.

-- At most one row. Without it the admin page cannot be opened.
create table private.admin_password (
  id boolean primary key default true check (id),
  hash text not null,
  is_initial boolean not null,
  changed_at timestamptz not null default now()
);

-- Wrong passwords, per account, so nobody can lock out anyone else.
create table private.admin_attempts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  attempts integer not null,
  since timestamptz not null default now()
);

-- Which sign-ins have entered the password. Signing out, or another device, needs it again.
create table private.admin_sessions (
  session_id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);
create index admin_sessions_user_id on private.admin_sessions (user_id);

-- Counts of unexpected errors. Holds no user and no free text, so it cannot hold what people write.
create table private.app_errors (
  day date not null,
  code text not null check (code ~ '^[A-Za-z0-9_]{1,40}$'),
  place text not null check (place ~ '^/[a-z/-]{0,40}$'),
  build text not null check (build ~ '^[a-z0-9]{1,12}$'),
  count integer not null default 1,
  last_at timestamptz not null default now(),
  primary key (day, code, place, build)
);

alter table private.admin_password enable row level security;
alter table private.admin_attempts enable row level security;
alter table private.admin_sessions enable row level security;
alter table private.app_errors enable row level security;
revoke all on
  private.admin_password, private.admin_attempts, private.admin_sessions, private.app_errors
  from public, anon, authenticated;

-- Password ----------------------------------------------------------------------------------------

-- bcrypt reads only the first 72 bytes, so anything longer is refused rather than cut short.
create function private.admin_password_allowed(password text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(char_length(password) >= 12 and octet_length(password) <= 72, false)
$$;

-- Used when deploying. Does nothing once a password exists, so it never undoes a change.
create function private.set_initial_admin_password(password text) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.admin_password_allowed(password) then
    raise exception 'invalid_password';
  end if;
  insert into private.admin_password (hash, is_initial)
    values (extensions.crypt(password, extensions.gen_salt('bf', 12)), true)
    on conflict do nothing;
end $$;

-- Returns 'ok', 'wrong', 'wait' or 'not_set'. These are returned, not raised, because raising would
-- undo the count of attempts. Allows 5 attempts in 15 minutes.
create function private.check_admin_password(password text) returns text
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
  if password is null or extensions.crypt(password, stored) <> stored then
    return 'wrong';
  end if;
  delete from private.admin_attempts where user_id = me;
  return 'ok';
end $$;

-- This sign-in, which stays the same when its token is refreshed.
create function private.session_id() returns text
language sql stable set search_path = '' as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id'
$$;

create function private.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (
    select from private.admin_sessions s
    where s.session_id = private.session_id() and s.user_id = auth.uid() and s.expires_at > now()
  ) then
    raise exception 'admin_locked';
  end if;
end $$;

-- API ---------------------------------------------------------------------------------------------
-- These run with the owner's rights, so each one checks the caller itself.

create function public.admin_unlock(password text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  result text := private.check_admin_password(password);
begin
  if result = 'ok' then
    delete from private.admin_sessions where expires_at <= now();
    insert into private.admin_sessions (session_id, user_id, expires_at)
      values (private.session_id(), auth.uid(), now() + interval '12 hours')
      on conflict (session_id) do update set expires_at = excluded.expires_at;
  end if;
  return result;
end $$;

create function public.admin_lock() returns void
language sql security definer set search_path = '' as $$
  delete from private.admin_sessions
    where session_id = private.session_id() and user_id = auth.uid()
$$;

-- Also closes the page everywhere else it is open.
create function public.admin_change_password(current_password text, new_password text) returns text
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
      hash = extensions.crypt(new_password, extensions.gen_salt('bf', 12)),
      is_initial = false,
      changed_at = now()
      where id;
    delete from private.admin_sessions where session_id <> private.session_id();
  end if;
  return result;
end $$;

-- Days are in the time zone of whoever is looking.
create function public.admin_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
          'assessments', a.assessments
        ) order by d.day desc
      )
      from (select today - n as day from generate_series(0, 13) n) d
      cross join lateral (
        select count(distinct user_id) as people, count(*) as assessments
        from public.assessments where (created_at at time zone zone)::date = d.day
      ) a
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

-- Any signed-in user's app can report an error. The table's checks refuse anything but short codes,
-- and the limit on rows stops it being filled up.
create function public.report_error(code text, place text, build text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'UTC')::date;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  delete from private.app_errors e where e.day < today - 30;
  if (select count(*) from private.app_errors e where e.day = today) >= 200 then
    return;
  end if;
  insert into private.app_errors as e (day, code, place, build)
    values (today, report_error.code, report_error.place, report_error.build)
    on conflict on constraint app_errors_pkey
    do update set count = e.count + 1, last_at = now();
end $$;

revoke all on function
  private.admin_password_allowed(text),
  private.set_initial_admin_password(text),
  private.check_admin_password(text),
  private.session_id(),
  private.require_admin()
  from public, anon, authenticated;
revoke all on function
  public.admin_unlock(text),
  public.admin_lock(),
  public.admin_change_password(text, text),
  public.admin_overview(),
  public.report_error(text, text, text)
  from public, anon;
grant execute on function
  public.admin_unlock(text),
  public.admin_lock(),
  public.admin_change_password(text, text),
  public.admin_overview(),
  public.report_error(text, text, text)
  to authenticated;
