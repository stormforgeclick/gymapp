-- Moving a finished workout (move_finished_workout) only takes the time zones
-- Postgres lists by name (pg_timezone_names, offsets from -12 to +14 h). A POSIX
-- zone such as '<-150>+150' (150 hours behind UTC) would make "today" there
-- days ahead of now, so it is refused. And whatever the zone, the new start is
-- never more than a day after now(). Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
  v_before text;
  -- Late today in the zone most ahead of UTC (+14 h).
  v_tz constant text := 'Pacific/Kiritimati';
  v_today_late timestamptz := ((now() at time zone 'Pacific/Kiritimati')::date + time '23:50') at time zone 'Pacific/Kiritimati';
begin
  perform pg_temp.make_user(a);
  w := pg_temp.make_finished_workout(a, now() - interval '10 days', now() - interval '10 days' + interval '1 hour',
         array[now() - interval '10 days' + interval '5 minutes']::timestamptz[]);
  v_before := pg_temp.workout_times(w, 'UTC');

  -- POSIX zones, and names Postgres doesn't list, are refused before anything moves.
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 12, '<-150>+150'), 'unknown time zone');
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 5, '<+150>-150'), 'unknown time zone');
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 5, 'UTC+150'), 'unknown time zone');
  perform pg_temp.assert_eq('a refused zone changes nothing', pg_temp.workout_times(w, 'UTC'), v_before);

  -- The absolute bound: more than a day after now() is refused in any zone.
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 12, 'UTC'), 'more than a day after now');
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 12, v_tz), 'more than a day after now');
  perform pg_temp.assert_eq('a refused move changes nothing', pg_temp.workout_times(w, 'UTC'), v_before);

  -- In the zone most ahead, late today is the latest it can go, still within a day of now().
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, %s, %L, %L)',
    w, ((v_today_late at time zone v_tz)::date - ((select started_at from public.workouts where id = w) at time zone v_tz)::date),
    v_tz, (select started_at from public.workouts where id = w)));
  perform pg_temp.assert_eq('it moved to today there, within a day of now()',
    (select ((started_at at time zone v_tz)::date = (now() at time zone v_tz)::date
             and started_at <= now() + interval '1 day')::text from public.workouts where id = w), 'true');
  perform pg_temp.expect_error(a, pg_temp.move_call(w, 1, v_tz), 'cannot be moved to a future day');

  raise exception 'ROLLBACK_TEST: move_workout_zones ok';
end $$;
