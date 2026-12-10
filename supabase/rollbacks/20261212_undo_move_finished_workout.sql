-- Undoes 20261212100000_move_finished_workout.sql and
-- 20261213100000_move_finished_workout_expected_start.sql: drops
-- move_finished_workout (either signature, whichever is there) and its helper
-- private.shift_days, and puts the two finished-workout guards
-- back as they were: validate_workout_update as in the baseline (with the
-- helpers in private since 20261031010000) and
-- prevent_finished_workout_set_changes as in 20261208100000_drop_workout_set_type.sql.
--
-- Data impact: none is undone. Workouts already moved stay on their new day;
-- only the permission to move them goes. The app has to be rolled back too: its
-- history detail offers the move, and it would fail with "Could not find the
-- function public.move_finished_workout". Older apps keep working: they never
-- call it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function if exists public.move_finished_workout(uuid, integer, text, timestamptz);
drop function if exists public.move_finished_workout(uuid, integer, text);
drop function private.shift_days(timestamptz, integer, text);

-- As in 20261030000000_baseline.sql, with private.owns_routine (20261031010000).
CREATE OR REPLACE FUNCTION "public"."validate_workout_update"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  -- No se puede reabrir ni editar un Workout ya cerrado.
  if old.finished_at is not null then
    raise exception 'Finished workouts cannot be modified';
  end if;

  -- La rutina elegida debe pertenecer al dueño del Workout.
  if new.routine_id is not null and not private.owns_routine(new.routine_id, new.user_id) then
    raise exception 'Workout routine must belong to the workout owner';
  end if;

  -- No permitir alterar el dueño.
  if new.user_id <> old.user_id then
    raise exception 'Workout owner cannot be changed';
  end if;

  return new;
end;
$$;

-- As in 20261208100000_drop_workout_set_type.sql.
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

    -- ...or correct its weight and reps, and nothing else.
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'weight' - 'reps' - 'updated_at')
         = (to_jsonb(old) - 'weight' - 'reps' - 'updated_at') then
      return new;
    end if;

    raise exception 'Finished workout sets cannot be modified';
  end if;

  return coalesce(new, old);
end;
$$;

commit;
