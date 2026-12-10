-- Moving a finished workout (move_finished_workout) never puts it on a future
-- day. "Future" is the phone's: a start whose day, in the phone's time zone, is
-- after today there. Today itself is allowed, at any time of day. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
  v_before text;
  -- Today in Tokyo (UTC+9); 23:50 there is a start late in the day, still today.
  v_tz constant text := 'Asia/Tokyo';
  v_today_late timestamptz := ((now() at time zone 'Asia/Tokyo')::date + time '23:50') at time zone 'Asia/Tokyo';
begin
  perform pg_temp.make_user(a);
  -- Three days ago at 23:50 in Tokyo.
  w := pg_temp.make_finished_workout(a, v_today_late - interval '3 days', v_today_late - interval '3 days' + interval '5 minutes',
         array[v_today_late - interval '3 days' + interval '1 minute']::timestamptz[]);
  v_before := pg_temp.workout_times(w, v_tz);

  -- Tomorrow is refused, and so is any later day.
  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, 4, %L)', w, v_tz),
    'cannot be moved to a future day');
  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, 40, %L)', w, v_tz),
    'cannot be moved to a future day');
  perform pg_temp.assert_eq('a refused move changes nothing', pg_temp.workout_times(w, v_tz), v_before);

  -- The time zone is required, and must be a real one.
  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, -1, null)', w),
    'days and time zone are required');
  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, -1, %L)', w, 'Nowhere/Nada'),
    'time zone');
  perform pg_temp.assert_eq('a bad time zone changes nothing', pg_temp.workout_times(w, v_tz), v_before);

  -- Today is fine, even late at night.
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, 3, %L)', w, v_tz));
  perform pg_temp.assert_eq('it moved to today',
    (select (started_at = v_today_late)::text from public.workouts where id = w), 'true');

  raise exception 'ROLLBACK_TEST: move_workout_future ok';
end $$;
