-- New comments in Meta count in the number beside it, and mark their request until someone opens its
-- page. See BRIEF.md section 7.
--
-- The app that is open while this is applied keeps working: it calls the same functions, and only
-- the number changes for it.

-- When someone last opened a request's page. Without a row, it is when they joined.
create table private.comments_read (
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null references private.requests (id) on delete cascade,
  read_at timestamptz not null,
  primary key (user_id, request_id)
);
create index comments_read_request_id on private.comments_read (request_id);
alter table private.comments_read enable row level security;
revoke all on private.comments_read from public, anon, authenticated;

-- Comments from before this are not new to anyone who has opened Meta since.
insert into private.comments_read (user_id, request_id, read_at)
  select u.id, r.id, private.meta_opened_at(u.id)
  from auth.users u cross join private.requests r
  where exists (select from private.request_comments c where c.request_id = r.id);

-- How many comments others wrote on a request since this person last opened its page, and after
-- `since`.
create function private.new_comments(request uuid, account uuid, since timestamptz default '-infinity')
returns bigint
language sql stable set search_path = '' as $$
  select count(*) from private.request_comments c
  where c.request_id = request
    and c.user_id is distinct from account
    and c.created_at > greatest(since, coalesce(
      (select s.read_at from private.comments_read s
        where s.user_id = account and s.request_id = request),
      (select u.created_at from auth.users u where u.id = account)
    ))
$$;
revoke all on function private.new_comments(uuid, uuid, timestamptz)
  from public, anon, authenticated;

-- As before, with the number of new comments.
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
      r.former_votes + (
        select count(*) from private.request_votes v where v.request_id = r.id
      ) as votes,
      exists (
        select from private.request_votes v where v.request_id = r.id and v.user_id = account
      ) as voted,
      (select count(*) from private.request_comments c where c.request_id = r.id) as comments,
      private.new_comments(r.id, account) as new_comments,
      coalesce(
        greatest(r.published_at, r.completed_at) > private.meta_opened_at(account), false
      ) as new,
      private.image_ids(r.id, null) as images,
      r.original, r.reason
    from private.requests r
    where r.status <> 'review' or private.is_admin(account)
    order by r.status, r.completed_at desc nulls first, votes desc, r.created_at
    limit 500
  ) l
$$;

-- As before, and the number also counts new comments since this person last opened Meta.
create or replace function public.meta_news(every_kind boolean default false) returns jsonb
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
    ) + (
      select coalesce(sum(private.new_comments(r.id, me, opened)), 0) from private.requests r
      where r.status <> 'review'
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

-- As before, and remembers that this person has now read them.
create or replace function public.request_comments(request uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  insert into private.comments_read (user_id, request_id, read_at)
    select me, r.id, now() from private.requests r
      where r.id = request and r.status <> 'review'
    on conflict (user_id, request_id) do update set read_at = excluded.read_at;
  return (
    select coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'by', case
            when c.former_part is not null then c.former_part
            when private.is_superadmin(c.user_id) then 'developer'
            when c.user_id = r.created_by then 'requestor'
            else 'other'
          end,
          'mine', coalesce(c.user_id = me, false),
          'body', c.body,
          'images', private.image_ids(r.id, c.id),
          'created_at', c.created_at
        ) order by c.created_at
      ),
      '[]'
    )
    from private.request_comments c join private.requests r on r.id = c.request_id
    where r.id = request and r.status <> 'review'
  );
end $$;
