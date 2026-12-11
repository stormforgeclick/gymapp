-- Undoes 20261216100000_shared_rows_owner_only.sql: puts back "Users view
-- exercises of shared routines" and "Users view sets of shared routines"
-- exactly as they were before it (read back from pg_policies on the local
-- database; the helper has been private.can_view_routine since 20261031010000).
--
-- Data impact: none. What comes back: anyone a routine is shared with can again
-- read its exercises and sets directly through the REST API, including the
-- author's notes and RIR. No app change is needed: the app never read them
-- directly as a non-owner.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

create policy "Users view exercises of shared routines" on public.routine_exercises
  as permissive for select to authenticated
  using (private.can_view_routine(routine_id, ( SELECT auth.uid() AS uid)));

create policy "Users view sets of shared routines" on public.routine_exercise_sets
  as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM public.routine_exercises re
  WHERE ((re.id = routine_exercise_sets.routine_exercise_id) AND private.can_view_routine(re.routine_id, ( SELECT auth.uid() AS uid))))));

commit;
