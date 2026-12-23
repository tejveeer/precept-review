-- Each request in Meta gets a headline and a page with comments. Everyone hears of a new request,
-- and those who upvoted one hear when work on it starts. See BRIEF.md section 7.
--
-- The app that is open while this is applied keeps working: it calls the same functions with fewer
-- arguments.

-- The start of a request, for one that got no headline of its own.
create function private.short_headline(body text) returns text
language sql immutable set search_path = '' as $$
  select case
    when char_length(b) <= 60 then coalesce(nullif(rtrim(b, '.'), ''), b)
    else regexp_replace(left(b, 58), '\s+\S*$', '') || '…'
  end
  from (select regexp_replace(private.clean(body), '\s+', ' ', 'g') as b) t
$$;

alter table private.requests
  add column headline text check (headline ~ '\S' and char_length(headline) <= 60),
  -- When it became public, which is news to everyone.
  add column published_at timestamptz;
update private.requests set
  headline = case
    when body = 'Read and record your reviews from AI apps, through MCP.' then 'MCP design'
    when body like 'Add a way to write to an AI %' then 'AI advice on practice'
    when body like 'Show whether the precepts were kept for the entire day %' then 'Whole-day tracking'
    else private.short_headline(body)
  end,
  published_at = case when status <> 'review' then created_at end;
alter table private.requests
  alter column headline set not null,
  add constraint requests_published_check check ((status = 'review') = (published_at is null));

create table private.request_comments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references private.requests (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null check (body ~ '\S' and char_length(body) <= 500),
  created_at timestamptz not null default now()
);
create index request_comments_request_id on private.request_comments (request_id, created_at);
create index request_comments_user_id on private.request_comments (user_id, created_at);
alter table private.request_comments enable row level security;
revoke all on private.request_comments from public, anon, authenticated;

-- What a personal notice is about. Until now that was always completion.
create type public.request_news as enum ('completed', 'started', 'comment');
alter table private.request_notices
  add column about public.request_news not null default 'completed',
  add column created_at timestamptz not null default now(),
  drop constraint request_notices_pkey,
  add primary key (request_id, user_id, about);
alter table private.request_notices alter column about drop default;

-- As before, with the headline, the number of comments and, for admins only, who made it. A request is also new when it became
-- public since this person last looked.
create or replace function private.request_list(account uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    jsonb_agg(
      to_jsonb(l) order by l.status, l.completed_at desc nulls first, l.votes desc, l.created_at
    ),
    '[]'
  )
  from (
    select
      r.id, r.kind, r.headline, r.body, r.status, r.created_at, r.completed_at,
      coalesce(r.created_by = account, false) as mine,
      case when (select private.is_admin(account)) then (
        select u.email::text from auth.users u where u.id = r.created_by
      ) end as maker,
      (select count(*) from private.request_votes v where v.request_id = r.id) as votes,
      exists (
        select from private.request_votes v where v.request_id = r.id and v.user_id = account
      ) as voted,
      (select count(*) from private.request_comments c where c.request_id = r.id) as comments,
      coalesce(
        greatest(r.published_at, r.completed_at) > private.meta_opened_at(account), false
      ) as new,
      r.original, r.reason
    from private.requests r
    where r.status <> 'review' or private.is_admin(account)
    order by r.status, r.completed_at desc nulls first, votes desc, r.created_at
    limit 500
  ) l
$$;

-- The number now also counts requests that became public. An app from before this change can only
-- say that something was completed, so it is told of nothing else.
drop function public.meta_news();
create function public.meta_news(every_kind boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  opened timestamptz := private.meta_opened_at(me);
begin
  return jsonb_build_object(
    'admin', private.is_admin(me),
    'superadmin', private.is_superadmin(me),
    'count', (
      select count(*) from private.requests r
      where (r.status = 'review' and private.is_admin(me) and r.created_at > opened)
        or r.published_at > opened
        or (r.completed_at > opened and not exists (
          select from private.request_notices n
          where n.request_id = r.id and n.user_id = me and n.about = 'completed'
        ))
    ),
    'notices', (
      select coalesce(
        jsonb_agg(
          jsonb_build_object(
            'id', r.id, 'kind', r.kind, 'headline', r.headline, 'body', r.body, 'about', n.about,
            'mine', coalesce(r.created_by = me, false)
          ) order by n.created_at desc
        ),
        '[]'
      )
      from private.request_notices n join private.requests r on r.id = n.request_id
      where n.user_id = me and n.closed_at is null and (every_kind or n.about = 'completed')
    )
  );
end $$;

create or replace function public.add_request(kind public.request_kind, body text) returns uuid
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
  insert into private.requests (created_by, kind, headline, body)
    values (
      me, add_request.kind, private.short_headline(add_request.body), private.clean(add_request.body)
    )
    returning id into new_id;
  insert into private.request_votes (request_id, user_id) values (new_id, me);
  return new_id;
end $$;

drop function public.finish_check(uuid, text, boolean, text, text);
create function public.finish_check(
  request uuid, key text, publish boolean, wording text, reason text, headline text default null
) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_review_key(key);
  update private.requests r set
      status = case when publish then 'requested' else 'review' end::public.request_status,
      published_at = case when publish then now() end,
      original = case when publish then null else r.body end,
      reason = case when publish then null else private.clean(finish_check.reason) end,
      headline = coalesce(private.clean(finish_check.headline), private.short_headline(wording)),
      body = private.clean(wording)
    where r.id = request and r.created_by = auth.uid() and r.status = 'review' and r.check_started;
  if not found then
    raise exception 'request_changed';
  end if;
end $$;

drop function public.admin_publish_request(uuid, text);
create function public.admin_publish_request(request uuid, body text, headline text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update private.requests r set
      status = 'requested',
      published_at = now(),
      headline = coalesce(
        private.clean(admin_publish_request.headline),
        private.short_headline(admin_publish_request.body)
      ),
      body = private.clean(admin_publish_request.body),
      original = null,
      reason = null
    where r.id = request and r.status = 'review';
  if not found then
    raise exception 'request_changed';
  end if;
end $$;

-- As before, and everyone who upvoted a request is told when work on it starts.
create or replace function public.admin_move_request(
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
  -- What was said about its earlier place no longer holds.
  delete from private.request_notices n where n.request_id = request and n.about <> 'comment';
  if seen = 'requested' then
    insert into private.request_notices (request_id, user_id, about)
      select request, v.user_id, 'started' from private.request_votes v where v.request_id = request;
  elsif next = 'completed' and creator is not null and not private.is_admin(creator) then
    insert into private.request_notices (request_id, user_id, about)
      select request, creator, 'completed'::public.request_news
      union
      select request, v.user_id, 'completed' from private.request_votes v
        where v.request_id = request;
  end if;
end $$;

-- Comments ----------------------------------------------------------------------------------------

-- Oldest first. Says only what part each writer has: the superadmin is the developer.
create function public.request_comments(request uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'by', case
            when private.is_superadmin(c.user_id) then 'developer'
            when c.user_id = r.created_by then 'requestor'
            else 'other'
          end,
          'mine', c.user_id = me,
          'body', c.body,
          'created_at', c.created_at
        ) order by c.created_at
      ),
      '[]'
    )
    from private.request_comments c join private.requests r on r.id = c.request_id
    where r.id = request and r.status <> 'review'
  );
end $$;

-- When the developer comments, the person who made the request is told.
create function public.add_comment(request uuid, body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  creator uuid;
begin
  if not private.is_admin(me) and (
    select count(*) from private.request_comments c
    where c.user_id = me and c.created_at > now() - interval '1 day'
  ) >= 30 then
    raise exception 'too_many_comments';
  end if;
  select r.created_by into creator from private.requests r
    where r.id = request and r.status <> 'review' for share;
  if not found then
    raise exception 'request_changed';
  end if;
  insert into private.request_comments (request_id, user_id, body)
    values (request, me, private.clean(add_comment.body));
  if creator <> me and private.is_superadmin(me) then
    insert into private.request_notices (request_id, user_id, about)
      values (request, creator, 'comment')
      on conflict (request_id, user_id, about)
        do update set closed_at = null, created_at = excluded.created_at;
  end if;
end $$;

create function public.admin_remove_comment(comment uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from private.request_comments c where c.id = comment;
end $$;

revoke all on function private.short_headline(text) from public, anon, authenticated;
revoke all on function
  public.meta_news(boolean),
  public.finish_check(uuid, text, boolean, text, text, text),
  public.admin_publish_request(uuid, text, text),
  public.request_comments(uuid),
  public.add_comment(uuid, text),
  public.admin_remove_comment(uuid)
  from public, anon;
grant execute on function
  public.meta_news(boolean),
  public.finish_check(uuid, text, boolean, text, text, text),
  public.admin_publish_request(uuid, text, text),
  public.request_comments(uuid),
  public.add_comment(uuid, text),
  public.admin_remove_comment(uuid)
  to authenticated;
