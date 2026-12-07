-- workout_sets.set_type says what a logged set was: normal, warmup, drop or
-- failure. It is chosen during the workout and follows the rules of weight and
-- reps: only the owner changes it, and once the workout is finished the owner can
-- still correct it (the full rule is in edit_finished_workouts.sql).
-- How each type counts on the Progress dashboard is in progress_sessions.sql.
-- Needs _helpers.sql.
--   owner = a, another user = b

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  e1 uuid;
  w uuid;
  we uuid;
  s1 uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  select id into e1 from public.gymbro_exercises order by id limit 1;

  insert into public.workouts (user_id, started_at) values (a, now()) returning id into w;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w, e1, 1) returning id into we;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps)
  values (we, 1, 60, 10) returning id into s1;

  -- A set nobody marked is normal, which is also what every set logged before
  -- the column existed becomes.
  perform pg_temp.assert_eq('a new set is normal',
    (select set_type::text from public.workout_sets where id = s1), 'normal');

  perform pg_temp.scalar_as(a, format(
    $q$update public.workout_sets set set_type = 'warmup' where id = %L returning set_type::text$q$, s1));
  perform pg_temp.assert_eq('the owner marks a warm-up while the workout is open',
    (select set_type::text from public.workout_sets where id = s1), 'warmup');

  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set set_type = 'superset' where id = %L$q$, s1),
    'invalid input value for enum');
  perform pg_temp.assert_eq('a rejected type leaves the set as it was',
    (select set_type::text from public.workout_sets where id = s1), 'warmup');

  perform pg_temp.assert_eq('another user changes nothing',
    pg_temp.scalar_as(b, format(
      $q$with changed as (update public.workout_sets set set_type = 'drop' where id = %L returning 1)
         select count(*) from changed$q$, s1)), '0');
  perform pg_temp.assert_eq('the set keeps the owner''s type',
    (select set_type::text from public.workout_sets where id = s1), 'warmup');

  -- The workout screen reads the type with the rest of the set.
  perform pg_temp.assert_eq('get_workout_exercises returns the type',
    pg_temp.scalar_as(a, format(
      $q$select sets -> 0 ->> 'set_type' from public.get_workout_exercises(%L, 'en')$q$, w)), 'warmup');

  -- Once the workout is finished the owner can still correct the type, like
  -- weight and reps.
  update public.workouts set finished_at = now() where id = w;
  perform pg_temp.assert_eq('the owner corrects the type of a finished set',
    pg_temp.scalar_as(a, format(
      $q$with changed as (update public.workout_sets set set_type = 'normal' where id = %L returning 1)
         select count(*) from changed$q$, s1)), '1');
  perform pg_temp.assert_eq('the corrected type is saved',
    (select set_type::text from public.workout_sets where id = s1), 'normal');

  raise exception 'ROLLBACK_TEST: workout_set_type ok';
end $$;
