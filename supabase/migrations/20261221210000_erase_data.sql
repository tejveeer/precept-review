-- Erases everything a user has written, and keeps their sign-in. They start again at the first run.
--
-- Users have no permission to delete rows, so history cannot be lost by accident through the API.
-- This is the one deliberate way to delete it, so it runs with the owner's rights and touches
-- only the caller's rows.
create function public.erase_my_data() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
begin
  if me is null then
    raise exception 'not_signed_in';
  end if;
  -- Versions and assessments go with their precepts.
  delete from public.precepts where user_id = me;
  delete from public.profiles where user_id = me;
end $$;

revoke all on function public.erase_my_data() from public, anon;
grant execute on function public.erase_my_data() to authenticated;
