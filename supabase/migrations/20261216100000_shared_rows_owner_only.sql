-- The exercises and sets of a routine are read directly only by its owner.
--
-- "Users view exercises of shared routines" (routine_exercises) and "Users view
-- sets of shared routines" (routine_exercise_sets) let anyone a routine is
-- shared with read its rows through the REST API, including the author's notes
-- (routine_exercises.notes) and the sets' RIR (routine_exercise_sets.rir), which
-- the shared preview and copies leave out (20261214100000_share_copy_privacy).
-- RLS can't hide a column, so both policies go:
--   - the owner keeps full access ("Owners manage routine exercises" and
--     "Owners manage routine sets", which also cover reading);
--   - anyone else sees a shared routine through SECURITY DEFINER functions
--     that check private.can_view_routine and leave notes and RIR out:
--     get_shared_routine_exercises (the preview), get_profile_routines,
--     get_shared_routine, import_routine and import_split.
-- The app never reads these tables directly as a non-owner: its only direct
-- access (updating an exercise of your own routine) is the owner's.
-- Undo: supabase/rollbacks/20261216_undo_shared_rows_owner_only.sql.

drop policy "Users view exercises of shared routines" on public.routine_exercises;
drop policy "Users view sets of shared routines" on public.routine_exercise_sets;
