-- Lets people delete their account. See BRIEF.md section 5.
--
-- Everything private goes with the user, because it refers to auth.users with "on delete cascade".
-- What they shared in Meta stays, but no longer refers to anyone: nobody, admins included, can tell
-- who wrote it.
--
-- The app that is open while this is applied keeps working.

alter table private.requests
  drop constraint requests_created_by_fkey,
  add foreign key (created_by) references auth.users (id) on delete set null,
  -- Upvotes of accounts that were deleted.
  add column former_votes int not null default 0,
  -- Whether someone who wasn't an admin made it, and has since deleted their account.
  add column by_former_user boolean not null default false;

alter table private.request_comments
  alter column user_id drop not null,
  drop constraint request_comments_user_id_fkey,
  add foreign key (user_id) references auth.users (id) on delete set null,
  -- The part its writer had, once their account is deleted.
  add column former_part text check (former_part in ('developer', 'requestor', 'other'));

alter table private.request_images
  alter column user_id drop not null,
  drop constraint request_images_user_id_fkey,
  add foreign key (user_id) references auth.users (id) on delete set null;

-- As before, and counts the upvotes of deleted accounts.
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

-- As before, and a comment keeps its writer's part after their account is deleted.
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

-- As before, and those who upvoted a request still hear that it was completed after its maker's
-- account is deleted.
create or replace function public.admin_move_request(
  request uuid, seen public.request_status, next public.request_status
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  creator uuid;
  by_former boolean;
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
    returning r.created_by, r.by_former_user into creator, by_former;
  if not found then
    raise exception 'request_changed';
  end if;
  -- What was said about its earlier place no longer holds.
  delete from private.request_notices n where n.request_id = request and n.about <> 'comment';
  if seen = 'requested' then
    insert into private.request_notices (request_id, user_id, about)
      select request, v.user_id, 'started' from private.request_votes v where v.request_id = request;
  elsif next = 'completed'
    and (by_former or (creator is not null and not private.is_admin(creator)))
  then
    insert into private.request_notices (request_id, user_id, about)
      select request, creator, 'completed'::public.request_news where creator is not null
      union
      select request, v.user_id, 'completed' from private.request_votes v
        where v.request_id = request;
  end if;
end $$;

-- Also for deleting an account that asked by email, in the SQL editor.
create function private.delete_account(account uuid) returns void
language plpgsql set search_path = '' as $$
begin
  update private.requests r set former_votes = r.former_votes + 1
    from private.request_votes v where v.request_id = r.id and v.user_id = account;
  update private.request_comments c set former_part = case
      when private.is_superadmin(account) then 'developer'
      when r.created_by = account then 'requestor'
      else 'other'
    end
    from private.requests r where r.id = c.request_id and c.user_id = account;
  update private.requests r set by_former_user = true
    where r.created_by = account and not private.is_admin(account);
  delete from auth.users u where u.id = account;
  -- Supabase's own list of sign-ins repeats the email address. It is Supabase's table, so losing
  -- access to it must not keep anyone from deleting their account.
  begin
    delete from auth.audit_log_entries e where e.payload ->> 'actor_id' = account::text;
  exception when undefined_table or insufficient_privilege then
    null;
  end;
end $$;

-- Runs with the owner's rights, because users can't delete rows, and touches only the caller. Asking
-- again after the account is gone does nothing.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;
  perform private.delete_account(auth.uid());
end $$;

revoke all on function private.delete_account(uuid) from public, anon, authenticated;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
