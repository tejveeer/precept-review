-- The Meta tab: what is being worked on, what people ask for, and what was completed.
-- Also admin accounts, which open the admin page without its password. See BRIEF.md section 5.
--
-- Everyone signed in can read every request. Nothing here says who made one or who upvoted it, not
-- even to admins. The tables are in the private schema, so only the functions below reach them.

create type public.request_kind as enum ('bug', 'feature', 'other');
-- In the order the tab shows them.
create type public.request_status as enum ('in_progress', 'requested', 'completed');

create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

create table private.requests (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users (id) on delete cascade,
  kind public.request_kind not null,
  body text not null check (body ~ '\S' and char_length(body) <= 300),
  status public.request_status not null default 'requested',
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'completed') = (completed_at is not null))
);
create index requests_created_by on private.requests (created_by, created_at);

create table private.request_votes (
  request_id uuid not null references private.requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (request_id, user_id)
);
create index request_votes_user_id on private.request_votes (user_id);

-- Who is told personally that a request was completed. Everyone else sees a number beside Meta.
create table private.request_notices (
  request_id uuid not null references private.requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  closed_at timestamptz,
  primary key (request_id, user_id)
);
create index request_notices_user_id on private.request_notices (user_id);

-- When someone last opened Meta. Without a row, it is when they joined.
create table private.meta_opened (
  user_id uuid primary key references auth.users (id) on delete cascade,
  opened_at timestamptz not null
);

alter table private.admins enable row level security;
alter table private.requests enable row level security;
alter table private.request_votes enable row level security;
alter table private.request_notices enable row level security;
alter table private.meta_opened enable row level security;
revoke all on
  private.admins, private.requests, private.request_votes, private.request_notices,
  private.meta_opened
  from public, anon, authenticated;

-- Helpers -----------------------------------------------------------------------------------------

create function private.is_admin(account uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from private.admins a where a.user_id = account)
$$;

-- An admin account, or any account that has entered the password on this sign-in.
create or replace function private.require_admin() returns void
language plpgsql stable set search_path = '' as $$
begin
  if not private.is_admin(auth.uid()) and not exists (
    select from private.admin_sessions s
    where s.session_id = private.session_id() and s.user_id = auth.uid() and s.expires_at > now()
  ) then
    raise exception 'admin_locked';
  end if;
end $$;

create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  return auth.uid();
end $$;

create function private.meta_opened_at(account uuid) returns timestamptz
language sql stable set search_path = '' as $$
  select coalesce(
    (select o.opened_at from private.meta_opened o where o.user_id = account),
    (select u.created_at from auth.users u where u.id = account)
  )
$$;

-- Requests as one person sees them: `mine` and `voted` are about that person only.
create function private.request_list(account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    jsonb_agg(
      to_jsonb(l) order by l.status, l.completed_at desc nulls first, l.votes desc, l.created_at
    ),
    '[]'
  )
  from (
    select
      r.id, r.kind, r.body, r.status, r.created_at, r.completed_at,
      r.created_by = account as mine,
      (select count(*) from private.request_votes v where v.request_id = r.id) as votes,
      exists (
        select from private.request_votes v where v.request_id = r.id and v.user_id = account
      ) as voted,
      coalesce(r.completed_at > private.meta_opened_at(account), false) as new
    from private.requests r
    order by r.status, r.completed_at desc nulls first, votes desc, r.created_at
    limit 500
  ) l
$$;

-- For everyone signed in --------------------------------------------------------------------------
-- These run with the owner's rights, so each one checks the caller itself.

-- What the app shows outside the tab: the number beside Meta and any personal notices.
create function public.meta_news() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  return jsonb_build_object(
    'admin', private.is_admin(me),
    'count', (
      select count(*) from private.requests r
      where r.completed_at > private.meta_opened_at(me)
        and not exists (
          select from private.request_notices n where n.request_id = r.id and n.user_id = me
        )
    ),
    'notices', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'body', r.body, 'mine', r.created_by = me
          ) order by r.completed_at desc
        ),
        '[]'
      )
      from private.request_notices n join private.requests r on r.id = n.request_id
      where n.user_id = me and n.closed_at is null
    )
  );
end $$;

-- Every request. Opening the tab also clears the number beside it.
create function public.open_meta() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  list jsonb := private.request_list(me);
begin
  insert into private.meta_opened (user_id, opened_at) values (me, now())
    on conflict (user_id) do update set opened_at = excluded.opened_at;
  return list;
end $$;

create function public.close_notices(requests uuid[]) returns void
language sql security definer set search_path = '' as $$
  update private.request_notices n set closed_at = now()
    where n.user_id = auth.uid() and n.request_id = any (requests) and n.closed_at is null
$$;

-- Starts with its maker's own upvote, which they can take back. Returns its id.
create function public.add_request(kind public.request_kind, body text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  new_id uuid;
begin
  if not private.is_admin(me) and (
    select count(*) from private.requests r
    where r.created_by = me and r.created_at > now() - interval '1 day'
  ) >= 10 then
    raise exception 'too_many_requests';
  end if;
  insert into private.requests (created_by, kind, body)
    values (me, add_request.kind, private.clean(add_request.body))
    returning id into new_id;
  insert into private.request_votes (request_id, user_id) values (new_id, me);
  return new_id;
end $$;

-- People can take back their own request until work on it starts.
create function public.remove_request(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from private.requests r
    where r.id = request and r.created_by = auth.uid() and r.status = 'requested';
  if not found then
    raise exception 'request_changed';
  end if;
end $$;

create function public.vote_request(request uuid, wanted boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  -- The lock makes a vote land either before the request is completed or not at all.
  perform from private.requests r where r.id = request and r.status <> 'completed' for share;
  if not found then
    raise exception 'request_changed';
  end if;
  if wanted then
    insert into private.request_votes (request_id, user_id) values (request, me)
      on conflict do nothing;
  else
    delete from private.request_votes v where v.request_id = request and v.user_id = me;
  end if;
end $$;

-- For admins --------------------------------------------------------------------------------------

create function public.admin_requests() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return private.request_list(auth.uid());
end $$;

-- `seen` is the status the admin was looking at, so two admins cannot undo each other by accident.
create function public.admin_move_request(
  request uuid, seen public.request_status, next public.request_status
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  creator uuid;
begin
  perform private.require_admin();
  -- One step at a time: a request is completed only from in progress.
  if (seen = 'requested' and next = 'completed') or (seen = 'completed' and next = 'requested') then
    raise exception 'invalid_request';
  end if;
  update private.requests r
    set status = next, completed_at = case when next = 'completed' then now() end
    where r.id = request and r.status = seen and seen <> next
    returning r.created_by into creator;
  if creator is null then
    raise exception 'request_changed';
  end if;
  if next = 'completed' and not private.is_admin(creator) then
    insert into private.request_notices (request_id, user_id)
      select request, creator
      union
      select request, v.user_id from private.request_votes v where v.request_id = request;
  else
    delete from private.request_notices n where n.request_id = request;
  end if;
end $$;

create function public.admin_remove_request(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from private.requests r where r.id = request;
end $$;

-- Nobody can remove themselves, so an admin cannot lock themselves out by accident.
create function public.admin_set_admin(account uuid, admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if admin then
    insert into private.admins (user_id) values (account) on conflict do nothing;
  elsif account = auth.uid() then
    raise exception 'own_account';
  else
    delete from private.admins a where a.user_id = account;
    delete from private.admin_sessions s where s.user_id = account;
  end if;
end $$;

-- As before, with each account's id and whether it is an admin.
create or replace function public.admin_accounts() returns jsonb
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
        u.id,
        u.email::text as email,
        private.is_admin(u.id) as admin,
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
      limit 500
    ) l
  );
end $$;

revoke all on function
  private.is_admin(uuid),
  private.require_user(),
  private.meta_opened_at(uuid),
  private.request_list(uuid)
  from public, anon, authenticated;
revoke all on function
  public.meta_news(),
  public.open_meta(),
  public.close_notices(uuid[]),
  public.add_request(public.request_kind, text),
  public.remove_request(uuid),
  public.vote_request(uuid, boolean),
  public.admin_requests(),
  public.admin_move_request(uuid, public.request_status, public.request_status),
  public.admin_remove_request(uuid),
  public.admin_set_admin(uuid, boolean)
  from public, anon;
grant execute on function
  public.meta_news(),
  public.open_meta(),
  public.close_notices(uuid[]),
  public.add_request(public.request_kind, text),
  public.remove_request(uuid),
  public.vote_request(uuid, boolean),
  public.admin_requests(),
  public.admin_move_request(uuid, public.request_status, public.request_status),
  public.admin_remove_request(uuid),
  public.admin_set_admin(uuid, boolean)
  to authenticated;
