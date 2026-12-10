-- Moving a workout (move_finished_workout) only works once it is finished: the
-- workout in progress is refused and stays as it is. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
  v_before text;
begin
  perform pg_temp.make_user(a);
  insert into public.workouts (user_id, started_at) values (a, now() - interval '1 hour') returning id into w;
  v_before := pg_temp.workout_times(w, 'UTC');

  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, -1, %L)', w, 'UTC'),
    'workout not found or not finished');
  perform pg_temp.assert_eq('the open workout did not move', pg_temp.workout_times(w, 'UTC'), v_before);

  raise exception 'ROLLBACK_TEST: move_workout_open ok';
end $$;
