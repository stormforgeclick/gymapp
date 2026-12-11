-- Who made the routine a copy comes from, for "Basada en la rutina de @juan"
-- on the copy.
--
-- get_routine_source_author(routine) returns the public identity of the
-- author of routines.source_routine_id (the person who owns the split it is
-- in), with what a person row shows: id, user_name, names and avatar. Only:
--   - for a routine the caller owns (a copy in one of their splits),
--   - while the source routine is still visible to the caller
--     (private.can_view_routine: not archived, its split shared with them),
--   - and when that author is someone else (a copy of your own routine says
--     nothing).
-- Otherwise it returns no row. Routines of a copied split are covered too:
-- clone_split_for_user already sets source_routine_id on each of them.
--
-- SECURITY DEFINER because the caller usually can't read the source row.
-- Signed-in users only.
-- Undo: supabase/rollbacks/20261215_undo_routine_source_author.sql.

create function public.get_routine_source_author(p_routine_id uuid)
returns table (
  id uuid,
  user_name text,
  first_name text,
  last_name text,
  avatar_url text
)
language sql
stable
security definer
set search_path to ''
as $$
  select u.id, u.user_name, u.first_name, u.last_name, u.avatar_url
  from public.routines copy
  join public.routines src on src.id = copy.source_routine_id
  join public.splits s on s.id = src.split_id
  join public.custom_users u on u.id = s.user_id
  where copy.id = p_routine_id
    and auth.uid() is not null
    and private.owns_routine(copy.id, auth.uid())
    and u.id <> auth.uid()
    and private.can_view_routine(src.id, auth.uid());
$$;

revoke all on function public.get_routine_source_author(uuid) from public, anon;
grant execute on function public.get_routine_source_author(uuid) to authenticated;
