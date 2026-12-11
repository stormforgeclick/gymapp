-- "Borrar cuenta" in Ajustes: delete_my_account() deletes the caller's account
-- and everything that is theirs, at once and for good.
--
-- Deleting the auth.users row is enough for most of it, through the foreign keys:
--   auth.users -> custom_users (cascade) -> splits, workouts, friendships (both
--   sides), trainer_gymbros (both sides), trainer_assignments (both sides),
--   trainer_applications, user_roles, user_socials (cascade);
--   splits -> routines -> routine_exercises -> routine_exercise_sets (cascade);
--   workouts -> workout_exercises -> workout_sets (cascade);
--   auth.identities, auth.sessions, auth.mfa_* and the other auth tables (cascade).
-- What others keep is only unlinked (ON DELETE SET NULL): the copies they made
-- of the person's routines and splits (source_routine_id, source_split_id), so
-- get_routine_source_author finds no author for them and returns no row;
-- trainer_applications.reviewed_by; trainer_assignments.imported_split_id.
--
-- Three things are deleted by hand first, because the cascade alone would fail:
--   - The person's workouts. A finished workout can't be modified
--     (validate_workout_update), and deleting a routine sets workouts.routine_id
--     to null: if the cascade reached the routines before the workouts, a
--     finished workout of a routine would refuse the delete.
--   - The trainer assignments of the person, or of their splits.
--     trainer_assignments.split_id is ON DELETE RESTRICT.
--   - The profile picture, <user id>/... in the avatars bucket. Storage has no
--     foreign key to the user, and refuses direct deletes unless
--     storage.allow_delete_query is set. The app removes the file through the
--     Storage API first (that also deletes the stored file); this deletes any
--     row left, so the public URL stops serving it.
--
-- SECURITY DEFINER because a person can't delete their auth user. Signed-in
-- users only, and only themselves (auth.uid()).
-- Undo: supabase/rollbacks/20261218_undo_delete_my_account.sql.

create function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  delete from public.workouts where user_id = v_uid;

  delete from public.trainer_assignments ta
   where ta.trainer_id = v_uid
      or ta.gymbro_id = v_uid
      or ta.split_id in (select s.id from public.splits s where s.user_id = v_uid);

  perform set_config('storage.allow_delete_query', 'true', true);
  delete from storage.objects o
   where o.bucket_id = 'avatars'
     and (storage.foldername(o.name))[1] = v_uid::text;
  perform set_config('storage.allow_delete_query', 'false', true);

  delete from auth.users where id = v_uid;
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;
