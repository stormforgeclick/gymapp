-- Three small fixes left by earlier reviews. Each function is redefined from its
-- live definition (pg_get_functiondef on the local database), changing only what
-- is described here. Signatures, grants and security settings stay the same.
--
-- 1. move_finished_workout: the "already moved" refusal is a 4xx, not a 500.
--    P0409 is not a code PostgREST knows, so it answered HTTP 500. The code is
--    now PT409: PostgREST answers a PTxxx code with that HTTP status, here 409
--    Conflict. Message and hint stay ("workout was already moved").
--    The app recognises PT409 (isWorkoutAlreadyMoved, src/lib/errors.ts). An
--    app installed before this change looks for P0409 only, so it shows the
--    generic "could not move" toast instead of "the date had already changed";
--    the workout is still not moved twice.
--
-- 2. get_progress_sessions: a new last column, checked_times (jsonb), on every
--    row: when each checked set of the whole workout was checked (every
--    exercise, with or without reps; sets without a time are left out), oldest
--    first; [] when none has a time. Progress picks a workout's day from it, as
--    History and the detail do. Every other column, and which rows come back,
--    stay as they were: the installed app reads them and ignores the new one.
--    A new column changes the result type, so the function is dropped and made
--    again with the same grants.
--
-- 3. prevent_finished_workout_exercise_changes (trigger
--    workout_exercises_block_finished_changes): an UPDATE is also checked
--    against the workout the row comes from (OLD.workout_id), as the set guard
--    does, so an exercise can't leave a finished workout for an open one.
--
-- Order: this goes to production before the update of the app that reads
-- checked_times and PT409.
-- Undo: supabase/rollbacks/20261217_undo_review_details.sql.

-- 1 --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.move_finished_workout(p_workout_id uuid, p_days integer, p_time_zone text, p_expected_started_at timestamp with time zone)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_started_at timestamptz;
  v_new_started_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_days is null or p_time_zone is null or p_expected_started_at is null then
    raise exception 'days, time zone and expected start are required';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_time_zone) then
    raise exception 'unknown time zone: %', p_time_zone;
  end if;

  -- The caller's own finished workout, locked until the move is done.
  select w.started_at into v_started_at
    from public.workouts w
   where w.id = p_workout_id
     and w.user_id = auth.uid()
     and w.finished_at is not null
     for update;
  if not found then raise exception 'workout not found or not finished'; end if;

  -- PT409: PostgREST answers it as HTTP 409 Conflict.
  if v_started_at <> p_expected_started_at then
    raise exception 'workout was already moved'
      using errcode = 'PT409',
            hint = 'Read the workout again: it no longer starts at the expected moment.';
  end if;

  v_new_started_at := private.shift_days(v_started_at, p_days, p_time_zone);

  if v_new_started_at > now() + interval '1 day' then
    raise exception 'A workout cannot be moved to a future day: more than a day after now';
  end if;
  if (v_new_started_at at time zone p_time_zone)::date > (now() at time zone p_time_zone)::date then
    raise exception 'A workout cannot be moved to a future day';
  end if;

  if p_days = 0 then return; end if;

  perform set_config('gymbro.moving_workout', p_workout_id::text, true);

  update public.workouts
     set started_at = v_new_started_at,
         finished_at = private.shift_days(finished_at, p_days, p_time_zone)
   where id = p_workout_id;

  update public.workout_sets s
     set completed_at = private.shift_days(s.completed_at, p_days, p_time_zone)
    from public.workout_exercises we
   where we.id = s.workout_exercise_id
     and we.workout_id = p_workout_id
     and s.completed_at is not null;

  perform set_config('gymbro.moving_workout', '', true);
end;
$function$;

-- 2 --------------------------------------------------------------------------

drop function public.get_progress_sessions(text);

CREATE FUNCTION public.get_progress_sessions(p_language text DEFAULT 'es'::text)
 RETURNS TABLE(workout_id uuid, routine_id uuid, started_at timestamp with time zone, finished_at timestamp with time zone, gymbro_exercise_id uuid, name text, muscle_group text, sets jsonb, checked_times jsonb)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select
    w.id,
    w.routine_id,
    w.started_at,
    w.finished_at,
    we.gymbro_exercise_id,
    case when p_language = 'es' then coalesce(en.name_es, en.name_en) else en.name_en end,
    case when p_language = 'es' then coalesce(tg.name_es, tg.name_en) else tg.name_en end,
    done.sets,
    checked.times
  from public.workouts w
  join public.workout_exercises we on we.workout_id = w.id
  join public.gymbro_exercises ge on ge.id = we.gymbro_exercise_id
  join public.exercise_names en on en.id = ge.exercise_name_id
  left join public.targets tg on tg.id = ge.target_id
  cross join lateral (
    select jsonb_agg(
             jsonb_build_object('weight', s.weight, 'reps', s.reps, 'completed_at', s.completed_at)
             order by s.position
           ) as sets
      from public.workout_sets s
     where s.workout_exercise_id = we.id
       and s.completed
       and s.reps > 0
  ) done
  -- When every checked set of the workout was checked, reps or not: its day.
  cross join lateral (
    select coalesce(jsonb_agg(s.completed_at order by s.completed_at), '[]'::jsonb) as times
      from public.workout_exercises we_all
      join public.workout_sets s on s.workout_exercise_id = we_all.id
     where we_all.workout_id = w.id
       and s.completed
       and s.completed_at is not null
  ) checked
  where w.user_id = (select auth.uid())
    and w.finished_at is not null
    and done.sets is not null
  order by w.finished_at, we.position;
$function$;

revoke all on function public.get_progress_sessions(text) from public, anon;
grant execute on function public.get_progress_sessions(text) to authenticated, service_role;

-- 3 --------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_finished_workout_exercise_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_workout_id uuid;
  v_finished_at timestamptz;
  v_old_finished_at timestamptz;
begin
  v_workout_id := coalesce(new.workout_id, old.workout_id);

  select finished_at
  into v_finished_at
  from public.workouts
  where id = v_workout_id;

  -- The workout the row comes from counts too: a row can't leave a finished one.
  if tg_op = 'UPDATE' and old.workout_id is distinct from new.workout_id then
    select finished_at
    into v_old_finished_at
    from public.workouts
    where id = old.workout_id;
  end if;

  if v_finished_at is not null or v_old_finished_at is not null then
    -- Removing an exercise from a routine detaches it from past workouts through
    -- the foreign key's ON DELETE SET NULL; nothing else may change.
    if tg_op = 'UPDATE'
       and pg_trigger_depth() > 1
       and old.routine_exercise_id is not null
       and new.routine_exercise_id is null
       and (to_jsonb(new) - 'routine_exercise_id' - 'updated_at')
         = (to_jsonb(old) - 'routine_exercise_id' - 'updated_at') then
      return new;
    end if;

    raise exception 'Finished workout exercises cannot be modified';
  end if;

  return coalesce(new, old);
end;
$function$;
