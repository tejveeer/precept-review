-- The Meta tab: what is being worked on, what people ask for, and what was completed.
-- Also admin accounts, which open the admin page without its password. See BRIEF.md section 5.
--
-- Everyone signed in can read every request. Nothing here says who made one or who upvoted it, not
-- even to admins. The tables are in the private schema, so only the functions below reach them.

create type public.request_kind as enum ('bug', 'feature', 'other');
-- In the order the tab shows them. Only admins see those in review.
create type public.request_status as enum ('review', 'in_progress', 'requested', 'completed');

create table private.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);

-- The one account that chooses admins, by the address it signs in with. Each deployment sets it, so
-- the address is in neither the app nor the code. It is always an admin itself.
create table private.superadmin (
  id boolean primary key default true check (id),
  email text not null check (email ~ '\S')
);

create table private.requests (
  id uuid primary key default gen_random_uuid(),
  -- Null when a migration added it, which counts as made by an admin.
  created_by uuid references auth.users (id) on delete cascade,
  kind public.request_kind not null,
  body text not null check (body ~ '\S' and char_length(body) <= 300),
  status public.request_status not null default 'review',
  -- While in review: whether the check began, what the person wrote if it was reworded, and why it
  -- was held back. The last two go once it is public.
  check_started boolean not null default false,
  original text check (char_length(original) <= 300),
  reason text check (char_length(reason) <= 200),
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  check ((status = 'completed') = (completed_at is not null)),
  check (status = 'review' or (original is null and reason is null))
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
alter table private.superadmin enable row level security;
alter table private.requests enable row level security;
alter table private.request_votes enable row level security;
alter table private.request_notices enable row level security;
alter table private.meta_opened enable row level security;
revoke all on
  private.admins, private.superadmin, private.requests, private.request_votes, private.request_notices,
  private.meta_opened
  from public, anon, authenticated;

-- Helpers -----------------------------------------------------------------------------------------

create function private.set_superadmin(address text) returns void
language sql set search_path = '' as $$
  insert into private.superadmin (email) values (lower(btrim(address)))
    on conflict (id) do update set email = excluded.email
$$;

-- Only a confirmed address counts, so nobody can claim it by just typing it.
create function private.is_superadmin(account uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select from auth.users u join private.superadmin s on s.email = lower(u.email)
    where u.id = account and u.email_confirmed_at is not null
  )
$$;

create function private.is_admin(account uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from private.admins a where a.user_id = account)
    or private.is_superadmin(account)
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
      coalesce(r.created_by = account, false) as mine,
      (select count(*) from private.request_votes v where v.request_id = r.id) as votes,
      exists (
        select from private.request_votes v where v.request_id = r.id and v.user_id = account
      ) as voted,
      coalesce(r.completed_at > private.meta_opened_at(account), false) as new,
      r.original, r.reason
    from private.requests r
    where r.status <> 'review' or private.is_admin(account)
    order by r.status, r.completed_at desc nulls first, votes desc, r.created_at
    limit 500
  ) l
$$;

-- For everyone signed in --------------------------------------------------------------------------
-- These run with the owner's rights, so each one checks the caller itself.

-- What the app shows outside the tab: the number beside Meta and any personal notices. For admins
-- the number includes requests that came in for review since they last looked.
create function public.meta_news() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  return jsonb_build_object(
    'admin', private.is_admin(me),
    'superadmin', private.is_superadmin(me),
    'count', (
      select count(*) from private.requests r
      where (
          r.status = 'review' and private.is_admin(me)
          and r.created_at > private.meta_opened_at(me)
        ) or (r.completed_at > private.meta_opened_at(me) and not exists (
          select from private.request_notices n where n.request_id = r.id and n.user_id = me
        ))
    ),
    'notices', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'body', r.body, 'mine', coalesce(r.created_by = me, false)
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

-- Starts in review, with its maker's own upvote. It cannot be taken back. Returns its id.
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

-- The check ---------------------------------------------------------------------------------------
-- apps/app/worker asks an AI whether a new request can go public, and for tidier wording. It proves
-- itself with a key that each deployment replaces. Without it, or if anything fails, the request
-- simply stays in review for an admin.

create table private.review_key (
  id boolean primary key default true check (id),
  hash text not null
);
alter table private.review_key enable row level security;
revoke all on private.review_key from public, anon, authenticated;

create function private.set_review_key(key text) returns void
language sql set search_path = '' as $$
  insert into private.review_key (hash) values (encode(sha256(convert_to(key, 'UTF8')), 'hex'))
    on conflict (id) do update set hash = excluded.hash
$$;

create function private.require_review_key(key text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (
    select from private.review_key k
    where k.hash = encode(sha256(convert_to(key, 'UTF8')), 'hex')
  ) then
    raise exception 'wrong_key';
  end if;
end $$;

-- Hands over the caller's own request, once, so nobody can run up the cost of checking.
create function public.start_check(request uuid, key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  found_request jsonb;
begin
  perform private.require_review_key(key);
  update private.requests r set check_started = true
    where r.id = request and r.created_by = auth.uid() and r.status = 'review'
      and not r.check_started
    returning jsonb_build_object('kind', r.kind, 'body', r.body) into found_request;
  if found_request is null then
    raise exception 'request_changed';
  end if;
  return found_request;
end $$;

-- Publishes the tidier wording, or leaves the request in review with the reason and both wordings.
create function public.finish_check(
  request uuid, key text, publish boolean, wording text, reason text
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_review_key(key);
  update private.requests r set
      status = case when publish then 'requested' else 'review' end::public.request_status,
      original = case when publish then null else r.body end,
      reason = case when publish then null else private.clean(finish_check.reason) end,
      body = private.clean(wording)
    where r.id = request and r.created_by = auth.uid() and r.status = 'review' and r.check_started;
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
  perform from private.requests r where r.id = request and r.status in ('requested', 'in_progress')
    for share;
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
  -- Publishing has its own function.
  if seen = 'review' or next = 'review'
    or (seen = 'requested' and next = 'completed')
    or (seen = 'completed' and next = 'requested')
  then
    raise exception 'invalid_request';
  end if;
  update private.requests r
    set status = next, completed_at = case when next = 'completed' then now() end
    where r.id = request and r.status = seen and seen <> next
    returning r.created_by into creator;
  if not found then
    raise exception 'request_changed';
  end if;
  if next = 'completed' and creator is not null and not private.is_admin(creator) then
    insert into private.request_notices (request_id, user_id)
      select request, creator
      union
      select request, v.user_id from private.request_votes v where v.request_id = request;
  else
    delete from private.request_notices n where n.request_id = request;
  end if;
end $$;

-- Makes a request in review public, in the admin's wording.
create function public.admin_publish_request(request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update private.requests r set
      status = 'requested',
      body = private.clean(admin_publish_request.body),
      original = null,
      reason = null
    where r.id = request and r.status = 'review';
  if not found then
    raise exception 'request_changed';
  end if;
end $$;

create function public.admin_remove_request(request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from private.requests r where r.id = request;
end $$;

-- Only the superadmin chooses admins. The password is not enough.
create function public.admin_set_admin(account uuid, admin boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_superadmin(auth.uid()) then
    raise exception 'not_superadmin';
  end if;
  if admin then
    insert into private.admins (user_id) values (account) on conflict do nothing;
  else
    delete from private.admins a where a.user_id = account;
    delete from private.admin_sessions s where s.user_id = account;
  end if;
end $$;

-- As before, with each account's id and whether it is an admin or the superadmin.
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
        private.is_superadmin(u.id) as superadmin,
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
  private.set_superadmin(text),
  private.is_superadmin(uuid),
  private.is_admin(uuid),
  private.require_user(),
  private.meta_opened_at(uuid),
  private.request_list(uuid),
  private.set_review_key(text),
  private.require_review_key(text)
  from public, anon, authenticated;
revoke all on function
  public.meta_news(),
  public.open_meta(),
  public.close_notices(uuid[]),
  public.add_request(public.request_kind, text),
  public.start_check(uuid, text),
  public.finish_check(uuid, text, boolean, text, text),
  public.vote_request(uuid, boolean),
  public.admin_move_request(uuid, public.request_status, public.request_status),
  public.admin_publish_request(uuid, text),
  public.admin_remove_request(uuid),
  public.admin_set_admin(uuid, boolean)
  from public, anon;
grant execute on function
  public.meta_news(),
  public.open_meta(),
  public.close_notices(uuid[]),
  public.add_request(public.request_kind, text),
  public.start_check(uuid, text),
  public.finish_check(uuid, text, boolean, text, text),
  public.vote_request(uuid, boolean),
  public.admin_move_request(uuid, public.request_status, public.request_status),
  public.admin_publish_request(uuid, text),
  public.admin_remove_request(uuid),
  public.admin_set_admin(uuid, boolean)
  to authenticated;
