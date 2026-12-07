-- Editing a finished workout: its owner may correct what was logged, from the
-- history. On a finished workout the owner may
--   * change the weight, reps and type of a set (updated_at follows through its
--     trigger),
--   * delete a set,
--   * delete the whole workout, which takes its exercises and sets with it.
-- Everything else stays fixed: no new sets or exercises, no moving a set (its
-- exercise, position or id), no changing its done mark, no changing an exercise
-- and no reopening the workout (validate_workout_update is unchanged). Open
-- workouts work exactly as before, and the RLS policies on the sets still let
-- only the owner touch them.
--
-- Deleting a finished workout needs no change to the exercise guard: the
-- foreign keys cascade after the workout row is gone, so when the guard on
-- workout_exercises (and then the one on workout_sets) looks the workout up it
-- finds nothing and lets the row go. A direct delete of an exercise still finds
-- its finished workout and is refused. edit_finished_workouts.sql tests both.
--
-- Undo: supabase/rollbacks/20261207_undo_edit_finished_workouts.sql.

-- Same as the baseline, plus the edits above. An UPDATE checks the workout the
-- set comes from as well as the one it would go to, so a set can't be moved out
-- of a finished workout or into one.
CREATE OR REPLACE FUNCTION "public"."prevent_finished_workout_set_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_workout_exercise_id uuid;
  v_finished_at timestamptz;
  v_old_finished_at timestamptz;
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

  if tg_op = 'UPDATE' then
    select w.finished_at
    into v_old_finished_at
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where we.id = old.workout_exercise_id;
  end if;

  if v_finished_at is not null or v_old_finished_at is not null then
    -- The owner may delete a logged set...
    if tg_op = 'DELETE' then
      return old;
    end if;

    -- ...or correct its weight, reps and type, and nothing else.
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'weight' - 'reps' - 'set_type' - 'updated_at')
         = (to_jsonb(old) - 'weight' - 'reps' - 'set_type' - 'updated_at') then
      return new;
    end if;

    raise exception 'Finished workout sets cannot be modified';
  end if;

  return coalesce(new, old);
end;
$$;

-- The owner may delete a workout whether it is open (discarding it) or finished
-- (from the history). Same owner check as before.
drop policy "Users delete active workouts" on public.workouts;

create policy "Users delete own workouts" on public.workouts
  for delete to authenticated
  using (user_id = (select auth.uid()));
