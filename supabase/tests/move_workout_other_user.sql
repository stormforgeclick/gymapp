-- Moving a finished workout (move_finished_workout): only its owner can. Another
-- user is refused and nothing moves; a visitor who is not signed in can't call
-- it at all. Needs _helpers.sql.
--   owner = a, another user = b

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  w uuid;
  v_before text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  w := pg_temp.make_finished_workout(a, now() - interval '5 days', now() - interval '5 days' + interval '1 hour',
         array[now() - interval '5 days' + interval '10 minutes']::timestamptz[]);
  v_before := pg_temp.workout_times(w, 'UTC');

  perform pg_temp.expect_error(b, format('select public.move_finished_workout(%L, -1, %L)', w, 'UTC'),
    'workout not found or not finished');
  perform pg_temp.expect_error(null, format('select public.move_finished_workout(%L, -1, %L)', w, 'UTC'),
    'permission denied');
  perform pg_temp.assert_eq('anon has no execute on it',
    has_function_privilege('anon', 'public.move_finished_workout(uuid, integer, text)', 'execute')::text, 'false');
  perform pg_temp.assert_eq('signed-in users have execute on it',
    has_function_privilege('authenticated', 'public.move_finished_workout(uuid, integer, text)', 'execute')::text, 'true');
  perform pg_temp.assert_eq('nothing moved', pg_temp.workout_times(w, 'UTC'), v_before);

  raise exception 'ROLLBACK_TEST: move_workout_other_user ok';
end $$;
