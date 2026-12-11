-- move_finished_workout, safe to send again and stricter with time zones. It
-- replaces the version of 20261212100000_move_finished_workout.sql (whose
-- signature is dropped); the guards and private.shift_days stay as they are.
--
-- move_finished_workout(workout, days, time zone, expected start):
--   * The app sends the started_at it saw. If the workout starts at another
--     moment now, the move was already made (its answer was lost and the app
--     sent it again, or a second tap) or something else moved it: it is refused
--     with its own code, P0409 ("workout was already moved"), and nothing
--     changes. A move adds days to wherever the workout is, so without this a
--     repeat would move it twice as far.
--   * Only the time zones Postgres lists by name (pg_timezone_names, offsets
--     from -12 to +14 h) are taken; a POSIX zone such as '<-150>+150' or any
--     other string is refused with "unknown time zone".
--   * Never more than a day after now(), whatever the zone; and, as before,
--     never on a day after today in the phone's time zone.
--
-- Order: this goes to production before the update of the app that calls it.
-- The app never shipped the first version (same release), so nothing calls the
-- dropped signature.
-- Undo (both migrations): supabase/rollbacks/20261212_undo_move_finished_workout.sql.

drop function public.move_finished_workout(uuid, integer, text);

create function public.move_finished_workout(
  p_workout_id uuid,
  p_days integer,
  p_time_zone text,
  p_expected_started_at timestamptz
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
$$;

-- New functions are granted to anon by the schema's default privileges, and this
-- one is for signed-in people only.
revoke all on function public.move_finished_workout(uuid, integer, text, timestamptz) from public, anon;
grant execute on function public.move_finished_workout(uuid, integer, text, timestamptz) to authenticated, service_role;
