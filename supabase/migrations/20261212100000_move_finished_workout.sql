-- Moving a finished workout to another day, from its detail in the history. The
-- whole workout moves: started_at, finished_at and the completed_at of every
-- set that has one shift by the same number of days, and keep their time of
-- day. A set without a time (undone, or done before completed_at existed) keeps
-- none.
--
-- move_finished_workout(workout, days, time zone):
--   * only the owner (auth.uid()), and only on a finished workout;
--   * the days are added in the phone's time zone (an IANA name, such as
--     'Europe/Madrid'), so a move across a clock change keeps the time of day
--     the phone shows (adding 24-hour days would move it by an hour);
--   * never to a future day: a move whose new start falls, in that time zone,
--     after today there is refused. Today itself is allowed at any time of day,
--     since the calendar offers it. The time zone comes from the phone, so the
--     check is the phone's notion of today; whatever zone is sent, the new start
--     is never more than a day ahead of now().
--
-- Getting past the finished-workout guards. A finished workout is frozen by two
-- triggers: validate_workout_update (the workout row) and
-- prevent_finished_workout_set_changes (its sets, where only weight and reps may
-- change); and the owner's UPDATE policy on workouts only covers open workouts.
-- The function is SECURITY DEFINER, so the update is not bound to that policy
-- (it checks the owner itself), and it names the workout it moves in a
-- transaction-local setting, gymbro.moving_workout, cleared before it returns.
-- Each guard lets a change through only when all of these hold:
--   * the setting names this very workout;
--   * the statement does not run as an API role (anon, authenticated): inside
--     the SECURITY DEFINER function it runs as the function's owner, so a
--     signed-in user who sets the setting by hand gets nothing;
--   * the change only moves times: started_at and finished_at of the workout
--     (which stays finished), completed_at of a set; everything else is equal.
-- Everything the guards refused before is still refused, open workouts work as
-- before, and apps installed today never call this.
--
-- Order: this goes to production before the update of the app that calls it.
-- Undo: supabase/rollbacks/20261212_undo_move_finished_workout.sql.

-- A moment moved by whole days on the calendar of p_time_zone, keeping the time
-- of day shown there. Null stays null.
create or replace function private.shift_days(p_moment timestamptz, p_days integer, p_time_zone text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((p_moment at time zone p_time_zone) + make_interval(days => p_days)) at time zone p_time_zone;
$$;

revoke all on function private.shift_days(timestamptz, integer, text) from public, anon, authenticated;

-- As in the baseline (validate_workout_update, with the helpers in private since
-- 20261031010000), plus the move of a finished workout described above.
CREATE OR REPLACE FUNCTION "public"."validate_workout_update"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
begin
  -- No se puede reabrir ni editar un Workout ya cerrado...
  if old.finished_at is not null then
    -- ...salvo moverlo de día con move_finished_workout: solo sus horas cambian.
    if current_setting('gymbro.moving_workout', true) = old.id::text
       and current_user not in ('anon', 'authenticated')
       and new.finished_at is not null
       and (to_jsonb(new) - 'started_at' - 'finished_at' - 'updated_at')
         = (to_jsonb(old) - 'started_at' - 'finished_at' - 'updated_at') then
      return new;
    end if;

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

-- As in 20261208100000_drop_workout_set_type.sql, plus the move of a finished
-- workout: inside it, a set may change its completed_at and nothing else.
CREATE OR REPLACE FUNCTION "public"."prevent_finished_workout_set_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_workout_exercise_id uuid;
  v_workout_id uuid;
  v_finished_at timestamptz;
  v_old_finished_at timestamptz;
begin
  v_workout_exercise_id := coalesce(
    new.workout_exercise_id,
    old.workout_exercise_id
  );

  select w.finished_at, w.id
  into v_finished_at, v_workout_id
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

    -- Moving the workout to another day (move_finished_workout) moves the time
    -- the set was done, and nothing else.
    if tg_op = 'UPDATE'
       and current_setting('gymbro.moving_workout', true) = v_workout_id::text
       and current_user not in ('anon', 'authenticated')
       and (to_jsonb(new) - 'completed_at' - 'updated_at')
         = (to_jsonb(old) - 'completed_at' - 'updated_at') then
      return new;
    end if;

    raise exception 'Finished workout sets cannot be modified';
  end if;

  return coalesce(new, old);
end;
$$;

create or replace function public.move_finished_workout(
  p_workout_id uuid,
  p_days integer,
  p_time_zone text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_started_at timestamptz;
  v_new_started_at timestamptz;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_days is null or p_time_zone is null then
    raise exception 'days and time zone are required';
  end if;

  -- The caller's own finished workout, locked until the move is done.
  select w.started_at into v_started_at
    from public.workouts w
   where w.id = p_workout_id
     and w.user_id = auth.uid()
     and w.finished_at is not null
     for update;
  if not found then raise exception 'workout not found or not finished'; end if;

  -- Also checks the time zone: an unknown one fails here.
  v_new_started_at := private.shift_days(v_started_at, p_days, p_time_zone);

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
$$;

-- New functions are granted to anon by the schema's default privileges, and this
-- one is for signed-in people only.
revoke all on function public.move_finished_workout(uuid, integer, text) from public, anon;
grant execute on function public.move_finished_workout(uuid, integer, text) to authenticated, service_role;
