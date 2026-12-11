-- Undoes 20261217100000_review_details.sql: puts back, as they were before it
-- (read back with pg_get_functiondef on the local database),
--   * move_finished_workout, refusing a stale expected start with P0409 again
--     (PostgREST answers it as HTTP 500);
--   * get_progress_sessions without the checked_times column (dropped and made
--     again, with the same grants: authenticated and service_role);
--   * prevent_finished_workout_exercise_changes, which again checks only the
--     workout a row goes to (NEW), not the one it comes from.
--
-- Data impact: none. No app change is needed: the app recognises P0409 as well
-- as PT409 (isWorkoutAlreadyMoved), and without checked_times Progress falls
-- back to the times of the sets it counts, as before.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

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

  if v_started_at <> p_expected_started_at then
    raise exception 'workout was already moved'
      using errcode = 'P0409',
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

drop function public.get_progress_sessions(text);

CREATE FUNCTION public.get_progress_sessions(p_language text DEFAULT 'es'::text)
 RETURNS TABLE(workout_id uuid, routine_id uuid, started_at timestamp with time zone, finished_at timestamp with time zone, gymbro_exercise_id uuid, name text, muscle_group text, sets jsonb)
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
    done.sets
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
  where w.user_id = (select auth.uid())
    and w.finished_at is not null
    and done.sets is not null
  order by w.finished_at, we.position;
$function$;

revoke all on function public.get_progress_sessions(text) from public, anon;
grant execute on function public.get_progress_sessions(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION public.prevent_finished_workout_exercise_changes()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_workout_id uuid;
  v_finished_at timestamptz;
begin
  v_workout_id := coalesce(new.workout_id, old.workout_id);

  select finished_at
  into v_finished_at
  from public.workouts
  where id = v_workout_id;

  if v_finished_at is not null then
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

commit;
