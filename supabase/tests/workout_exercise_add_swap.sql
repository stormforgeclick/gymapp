-- Adding and swapping an exercise during a workout, for that workout only: the
-- routine stays the same.
--   * add_workout_exercise(workout, exercise, id) appends the exercise last,
--     with no routine exercise behind it and one empty set. Sending the same id
--     again (an offline replay) adds nothing more.
--   * A swap is the update the app sends: gymbro_exercise_id on the same
--     workout_exercises row. The row keeps its id, position, routine exercise
--     (so the planned reps stay on its sets) and its logged sets.
-- Only the owner, and only while the workout is open. Needs _helpers.sql.
--   owner = a, another user = b

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_ex uuid[];
  v_extra uuid;
  v_new uuid;
  v_workout uuid;
  v_first uuid;
  v_added uuid;
  v_id uuid := gen_random_uuid();
  v_set uuid;
  v_routine_before text;
  v_snapshot text;
  -- The same update the app sends for a swap, counting the rows it changed.
  v_swap text := $q$with u as (update public.workout_exercises set gymbro_exercise_id = %L where id = %L returning id) select count(*) from u$q$;
  v_routine_rows text := $q$select string_agg(re.id || ':' || re.position || ':' || re.gymbro_exercise_id || ':' || coalesce((select string_agg(s.id || '/' || s.position || '/' || s.min_reps || '-' || s.max_reps, ';' order by s.position) from public.routine_exercise_sets s where s.routine_exercise_id = re.id), ''), ',' order by re.position) from public.routine_exercises re where re.routine_id = %L$q$;
  v_exercises text := $q$select string_agg(id || ':' || position || ':' || gymbro_exercise_id || ':' || coalesce(routine_exercise_id::text, '-'), ',' order by position) from public.workout_exercises where workout_id = %L$q$;
  v_sets text := $q$select string_agg(id || ':' || position || ':' || coalesce(weight::text, '-') || ':' || coalesce(reps::text, '-') || ':' || completed, ',' order by position) from public.workout_sets where workout_exercise_id = %L$q$;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  select array_agg(id) into v_ex from (select id from public.gymbro_exercises order by id limit 2) x;
  select id into v_extra from public.gymbro_exercises where id <> all (v_ex) order by id limit 1;
  select id into v_new from public.gymbro_exercises where id <> all (v_ex) and id <> v_extra order by id limit 1;

  -- A routine with two exercises, and a workout started from it.
  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Add test', '#112233', null)$q$)::uuid;
  perform pg_temp.scalar_as(a,
    format($q$select count(*) from public.add_routine_exercises(%L, %L::uuid[])$q$, v_routine, v_ex));
  v_routine_before := pg_temp.scalar_as(a, format(v_routine_rows, v_routine));
  v_workout := pg_temp.scalar_as(a, format($q$select public.start_workout(%L)$q$, v_routine))::uuid;
  select id into v_first from public.workout_exercises where workout_id = v_workout and position = 1;

  -- 0. Only signed-in users may call it.
  perform pg_temp.assert_eq('signed-in users can call add_workout_exercise',
    has_function_privilege('authenticated', 'public.add_workout_exercise(uuid, uuid, uuid)', 'execute')::text, 'true');
  perform pg_temp.assert_eq('anon cannot call add_workout_exercise',
    has_function_privilege('anon', 'public.add_workout_exercise(uuid, uuid, uuid)', 'execute')::text, 'false');
  perform pg_temp.expect_error(null,
    format($q$select public.add_workout_exercise(%L, %L)$q$, v_workout, v_extra), 'permission denied');

  -- 1. The owner adds an exercise: last, with no routine exercise and one empty set.
  v_added := pg_temp.scalar_as(a,
    format($q$select public.add_workout_exercise(%L, %L, %L)$q$, v_workout, v_extra, v_id))::uuid;
  perform pg_temp.assert_eq('it returns the id it was given', v_added::text, v_id::text);
  perform pg_temp.assert_eq('the exercise is appended last, outside the routine',
    (select position || ':' || gymbro_exercise_id || ':' || coalesce(routine_exercise_id::text, '-')
       from public.workout_exercises where id = v_added),
    '3:' || v_extra || ':-');
  perform pg_temp.assert_eq('it has one empty set',
    (select string_agg(position || ':' || coalesce(weight::text, '-') || ':' || coalesce(reps::text, '-') || ':' || completed, ',')
       from public.workout_sets where workout_exercise_id = v_added),
    '1:-:-:false');
  perform pg_temp.assert_eq('the workout screen reads it, with no planned reps',
    pg_temp.scalar_as(a, format($q$
      select position || ':' || jsonb_array_length(sets) || ':' || coalesce(sets -> 0 ->> 'target_min_reps', '-')
        from public.get_workout_exercises(%L, 'en') where id = %L$q$, v_workout, v_added)),
    '3:1:-');
  perform pg_temp.assert_eq('the routine is unchanged',
    pg_temp.scalar_as(a, format(v_routine_rows, v_routine)), v_routine_before);

  -- Without an id, a new one is made, after the last one.
  v_added := pg_temp.scalar_as(a,
    format($q$select public.add_workout_exercise(%L, %L)$q$, v_workout, v_new))::uuid;
  perform pg_temp.assert_eq('a second add goes after it',
    (select position::text from public.workout_exercises where id = v_added), '4');
  perform pg_temp.assert_eq('the routine is still unchanged',
    pg_temp.scalar_as(a, format(v_routine_rows, v_routine)), v_routine_before);

  -- 2. The same id again (an offline replay) adds nothing more.
  v_snapshot := pg_temp.scalar_as(a, format(v_exercises, v_workout));
  perform pg_temp.assert_eq('a replay returns the same id',
    pg_temp.scalar_as(a,
      format($q$select public.add_workout_exercise(%L, %L, %L)$q$, v_workout, v_extra, v_id)),
    v_id::text);
  perform pg_temp.assert_eq('a replay adds no exercise',
    pg_temp.scalar_as(a, format(v_exercises, v_workout)), v_snapshot);
  perform pg_temp.assert_eq('a replay adds no set',
    (select count(*)::text from public.workout_sets where workout_exercise_id = v_id), '1');

  -- 3. Another user is refused, and nothing changes.
  perform pg_temp.expect_error(b,
    format($q$select public.add_workout_exercise(%L, %L)$q$, v_workout, v_extra),
    'workout not found or not active');
  perform pg_temp.expect_error(b,
    format($q$select public.add_workout_exercise(%L, %L, %L)$q$, v_workout, v_extra, v_id),
    'workout not found or not active');
  perform pg_temp.assert_eq('another user added nothing',
    pg_temp.scalar_as(a, format(v_exercises, v_workout)), v_snapshot);

  -- An exercise that doesn't exist is refused.
  perform pg_temp.expect_error(a,
    format($q$select public.add_workout_exercise(%L, gen_random_uuid())$q$, v_workout),
    'exercise not found');
  perform pg_temp.assert_eq('an unknown exercise added nothing',
    pg_temp.scalar_as(a, format(v_exercises, v_workout)), v_snapshot);

  -- 4. Swap while open: same row, position, routine exercise and sets.
  update public.workout_sets set weight = 60, reps = 10, completed = true
   where workout_exercise_id = v_first and position = 1;
  select id into v_set from public.workout_sets where workout_exercise_id = v_first and position = 1;
  v_snapshot := pg_temp.scalar_as(a, format(v_sets, v_first));

  perform pg_temp.assert_eq('another user swaps 0 rows',
    pg_temp.scalar_as(b, format(v_swap, v_new, v_first)), '0');
  perform pg_temp.assert_eq('the exercise is unchanged after the other user',
    (select gymbro_exercise_id::text from public.workout_exercises where id = v_first), v_ex[1]::text);

  perform pg_temp.assert_eq('the owner swaps 1 row',
    pg_temp.scalar_as(a, format(v_swap, v_new, v_first)), '1');
  perform pg_temp.assert_eq('same row and position, new exercise, same routine exercise',
    (select id || ':' || position || ':' || gymbro_exercise_id || ':' || routine_exercise_id
       from public.workout_exercises where id = v_first),
    v_first || ':1:' || v_new || ':'
      || (select id from public.routine_exercises where routine_id = v_routine and position = 1));
  perform pg_temp.assert_eq('the logged sets are kept',
    pg_temp.scalar_as(a, format(v_sets, v_first)), v_snapshot);
  perform pg_temp.assert_eq('the planned reps stay on the swapped sets',
    pg_temp.scalar_as(a, format($q$
      select (sets -> 0 ->> 'id') || ':' || coalesce(sets -> 0 ->> 'target_min_reps', '-')
        from public.get_workout_exercises(%L, 'en') where id = %L$q$, v_workout, v_first)),
    v_set || ':' || (select coalesce(s.min_reps::text, '-') from public.routine_exercise_sets s
                       join public.routine_exercises re on re.id = s.routine_exercise_id
                      where re.routine_id = v_routine and re.position = 1 and s.position = 1));
  perform pg_temp.assert_eq('the routine is unchanged by the swap',
    pg_temp.scalar_as(a, format(v_routine_rows, v_routine)), v_routine_before);

  -- 5. Once finished, neither an add nor a swap goes through.
  perform pg_temp.scalar_as(a, format($q$select public.finish_workout(%L)$q$, v_workout));
  v_snapshot := pg_temp.scalar_as(a, format(v_exercises, v_workout));

  perform pg_temp.expect_error(a,
    format($q$select public.add_workout_exercise(%L, %L)$q$, v_workout, v_extra),
    'workout not found or not active');
  perform pg_temp.expect_error(a, format(v_swap, v_ex[2], v_first),
    'Finished workout exercises cannot be modified');
  perform pg_temp.assert_eq('a finished workout keeps its exercises',
    pg_temp.scalar_as(a, format(v_exercises, v_workout)), v_snapshot);

  raise exception 'ROLLBACK_TEST: workout_exercise_add_swap ok';
end $$;
