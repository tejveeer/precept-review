-- Up to three images on a request or a comment in Meta. See BRIEF.md section 7.
--
-- They are kept here rather than in file storage, so that they are private in the same way as the
-- words they come with, and go when those go. The app makes them small first, which also leaves out
-- hidden details such as where a photo was taken.
--
-- The app that is open while this is applied keeps working: the images are optional.

create table private.request_images (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references private.requests (id) on delete cascade,
  -- Null when it belongs to the request itself.
  comment_id uuid references private.request_comments (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  position smallint not null check (position between 1 and 3),
  -- Only JPEG, which is what the app sends.
  data bytea not null check (
    octet_length(data) <= 400 * 1024 and substring(data from 1 for 3) = '\xffd8ff'::bytea
  ),
  created_at timestamptz not null default now(),
  unique nulls not distinct (request_id, comment_id, position)
);
create index request_images_comment_id on private.request_images (comment_id);
create index request_images_user_id on private.request_images (user_id, created_at);
alter table private.request_images enable row level security;
revoke all on private.request_images from public, anon, authenticated;

create function private.image_ids(request uuid, comment uuid) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(i.id order by i.position), '[]')
  from private.request_images i
  where i.request_id = request and i.comment_id is not distinct from comment
$$;

-- As text that JSON can carry, on one line.
create function private.image_text(data bytea) returns text
language sql immutable set search_path = '' as $$
  select translate(encode(data, 'base64'), E'\n', '')
$$;

-- `images` are JPEG files in base64.
create function private.add_images(request uuid, comment uuid, images text[]) returns void
language plpgsql set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if cardinality(images) > 3 then
    raise exception 'invalid_request';
  end if;
  if not private.is_admin(me) and cardinality(images) + (
    select count(*) from private.request_images i
    where i.user_id = me and i.created_at > now() - interval '1 day'
  ) > 15 then
    raise exception 'too_many_images';
  end if;
  insert into private.request_images (request_id, comment_id, user_id, position, data)
    select request, comment, me, t.n, decode(t.image, 'base64')
    from unnest(images) with ordinality as t (image, n);
end $$;

-- As before, with the ids of its images.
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
      private.image_ids(r.id, null) as images,
      r.original, r.reason
    from private.requests r
    where r.status <> 'review' or private.is_admin(account)
    order by r.status, r.completed_at desc nulls first, votes desc, r.created_at
    limit 500
  ) l
$$;

drop function public.add_request(public.request_kind, text);
create function public.add_request(
  kind public.request_kind, body text, images text[] default '{}'
) returns uuid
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
  perform private.add_images(new_id, null, images);
  return new_id;
end $$;

-- As before, with the images, which the check looks at too.
create or replace function public.start_check(request uuid, key text) returns jsonb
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
  return found_request || jsonb_build_object('images', (
    select coalesce(jsonb_agg(private.image_text(i.data) order by i.position), '[]')
    from private.request_images i
    where i.request_id = request and i.comment_id is null
  ));
end $$;

-- As before, with the ids of each comment's images.
create or replace function public.request_comments(request uuid) returns jsonb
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

drop function public.add_comment(uuid, text);
create function public.add_comment(
  request uuid, body text, images text[] default '{}'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
  creator uuid;
  new_id uuid;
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
    values (request, me, private.clean(add_comment.body))
    returning id into new_id;
  perform private.add_images(request, new_id, images);
  if creator <> me and private.is_superadmin(me) then
    insert into private.request_notices (request_id, user_id, about)
      values (request, creator, 'comment')
      on conflict (request_id, user_id, about)
        do update set closed_at = null, created_at = excluded.created_at;
  end if;
end $$;

-- One image, for whoever can see what it belongs to. Null when it is gone.
create function public.meta_image(image uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := private.require_user();
begin
  return (
    select private.image_text(i.data)
    from private.request_images i join private.requests r on r.id = i.request_id
    where i.id = image and (r.status <> 'review' or private.is_admin(me))
  );
end $$;

create function public.admin_remove_image(image uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from private.request_images i where i.id = image;
end $$;

revoke all on function
  private.image_ids(uuid, uuid), private.image_text(bytea), private.add_images(uuid, uuid, text[])
  from public, anon, authenticated;
revoke all on function
  public.add_request(public.request_kind, text, text[]),
  public.add_comment(uuid, text, text[]),
  public.meta_image(uuid),
  public.admin_remove_image(uuid)
  from public, anon;
grant execute on function
  public.add_request(public.request_kind, text, text[]),
  public.add_comment(uuid, text, text[]),
  public.meta_image(uuid),
  public.admin_remove_image(uuid)
  to authenticated;
