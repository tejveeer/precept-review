-- Deletes the caller's account and everything that belongs to it. See BRIEF.md section 5.
--
-- Every table that holds something of a user's refers to auth.users with "on delete cascade", so
-- deleting the user is enough. It runs with the owner's rights, because users can't delete rows,
-- and touches only the caller. Asking again after the account is gone does nothing.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  delete from auth.users where id = me;
  -- Supabase's own list of sign-ins repeats the email address. It is Supabase's table, so losing
  -- access to it must not keep anyone from deleting their account.
  begin
    delete from auth.audit_log_entries where payload ->> 'actor_id' = me::text;
  exception when undefined_table or insufficient_privilege then
    null;
  end;
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
