-- Undoes 20261207100000_edit_finished_workouts.sql: the sets of a finished
-- workout are frozen again, and only an open workout can be deleted.
--
-- Data impact: none is undone. Every weight, reps and type already corrected,
-- and every set or workout already deleted, stays as it is; only the permission
-- goes back. The app has to be rolled back too: its history screen offers the
-- edits, and they would fail with "Finished workout sets cannot be modified"
-- (deleting a finished workout would delete nothing).
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

-- As in 20261030000000_baseline.sql.
CREATE OR REPLACE FUNCTION "public"."prevent_finished_workout_set_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_workout_exercise_id uuid;
  v_finished_at timestamptz;
begin
  v_workout_exercise_id := coalesce(
    new.workout_exercise_id,
    old.workout_exercise_id
  );

  select w.finished_at
  into v_finished_at
  from public.workout_exercises we
  join public.workouts w on w.id = we.workout_id
  where we.id = v_workout_exercise_id;

  if v_finished_at is not null then
    raise exception 'Finished workout sets cannot be modified';
  end if;

  return coalesce(new, old);
end;
$$;

-- As in 20261030000000_baseline.sql.
drop policy if exists "Users delete own workouts" on public.workouts;

CREATE POLICY "Users delete active workouts" ON "public"."workouts" FOR DELETE TO "authenticated" USING ((("user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("finished_at" IS NULL)));

commit;
