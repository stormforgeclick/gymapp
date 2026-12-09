-- Saving the sets of a routine exercise with replace_routine_exercise_sets: the
-- sets end up exactly as sent, in that order, whatever positions the stored ones
-- had. The editor saves on its own, so it can send a set it already saved without
-- its id (it never learned it) or leave out a set in the middle.
-- Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_other uuid;
  v_re uuid;
  v_re2 uuid;
  v_s1 uuid;
  v_s2 uuid;
  v_s3 uuid;
  v_foreign uuid;
  v_before text;
  v_save text := $q$select count(*) from public.replace_routine_exercise_sets(%L, %L::jsonb)$q$;
  -- position:min-max:weight of each set, in order.
  v_shape text := $q$select string_agg(position || ':' || min_reps || '-' || max_reps || ':' || coalesce(trim_scale(weight)::text, '-'), ',' order by position) from public.routine_exercise_sets where routine_exercise_id = %L$q$;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Sets test', '#112233', null)$q$)::uuid;
  select id into v_other from public.gymbro_exercises order by id offset 1 limit 1;
  perform pg_temp.scalar_as(a, format(
    $q$select count(*) from public.add_routine_exercises(%L, %L::uuid[])$q$, v_routine,
    (select array_agg(id) from (select id from public.gymbro_exercises order by id limit 2) x)));
  select id into v_re from public.routine_exercises where routine_id = v_routine and position = 1;
  select id into v_re2 from public.routine_exercises where routine_id = v_routine and position = 2;
  select id into v_s1 from public.routine_exercise_sets where routine_exercise_id = v_re and position = 1;
  perform pg_temp.assert_eq('a new exercise starts with one set', pg_temp.scalar_as(a, format(v_shape, v_re)), '1:8-12:-');

  -- 1. Adding a set, then another: the second save sends the first added set
  --    again without its id, as the editor does. It must not collide with the
  --    copy already stored at position 2.
  perform pg_temp.scalar_as(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_s1, 'min_reps', 8, 'max_reps', 12, 'weight', 60),
    jsonb_build_object('min_reps', 8, 'max_reps', 12, 'weight', 60))));
  perform pg_temp.assert_eq('one set added', pg_temp.scalar_as(a, format(v_shape, v_re)), '1:8-12:60,2:8-12:60');

  perform pg_temp.scalar_as(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_s1, 'min_reps', 8, 'max_reps', 12, 'weight', 60),
    jsonb_build_object('min_reps', 8, 'max_reps', 12, 'weight', 60),
    jsonb_build_object('min_reps', 6, 'max_reps', 8, 'weight', 65))));
  perform pg_temp.assert_eq('a second set added', pg_temp.scalar_as(a, format(v_shape, v_re)),
    '1:8-12:60,2:8-12:60,3:6-8:65');
  perform pg_temp.assert_eq('the set sent with its id keeps it',
    (select id::text from public.routine_exercise_sets where routine_exercise_id = v_re and position = 1), v_s1::text);

  -- 2. Leaving out the first set: the others move up and keep their ids.
  select id into v_s2 from public.routine_exercise_sets where routine_exercise_id = v_re and position = 2;
  select id into v_s3 from public.routine_exercise_sets where routine_exercise_id = v_re and position = 3;
  perform pg_temp.scalar_as(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_s2, 'min_reps', 8, 'max_reps', 12, 'weight', 60),
    jsonb_build_object('id', v_s3, 'min_reps', 6, 'max_reps', 8, 'weight', 65))));
  perform pg_temp.assert_eq('the first set removed', pg_temp.scalar_as(a, format(v_shape, v_re)),
    '1:8-12:60,2:6-8:65');
  perform pg_temp.assert_eq('the remaining sets keep their ids',
    (select string_agg(id::text, ',' order by position) from public.routine_exercise_sets where routine_exercise_id = v_re),
    v_s2 || ',' || v_s3);

  -- 3. Reordering two stored sets by sending them swapped.
  perform pg_temp.scalar_as(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_s3, 'min_reps', 6, 'max_reps', 8, 'weight', 65),
    jsonb_build_object('id', v_s2, 'min_reps', 8, 'max_reps', 12, 'weight', 60))));
  perform pg_temp.assert_eq('two sets swapped', pg_temp.scalar_as(a, format(v_shape, v_re)),
    '1:6-8:65,2:8-12:60');

  -- 4. What it refused before, it still refuses, and changes nothing.
  v_before := pg_temp.scalar_as(a, format(v_shape, v_re));
  select id into v_foreign from public.routine_exercise_sets where routine_exercise_id = v_re2 limit 1;
  perform pg_temp.expect_error(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_foreign, 'min_reps', 5, 'max_reps', 5))), 'not found');
  perform pg_temp.expect_error(a, format(v_save, v_re, '[]'), 'at least one set required');
  perform pg_temp.expect_error(a, format(v_save, v_re, null), 'at least one set required');
  perform pg_temp.expect_error(b, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('min_reps', 5, 'max_reps', 5))), 'not found or not owned');
  -- A set sent twice would leave a gap in the positions.
  perform pg_temp.expect_error(a, format(v_save, v_re, jsonb_build_array(
    jsonb_build_object('id', v_s2, 'min_reps', 8, 'max_reps', 12),
    jsonb_build_object('id', v_s2, 'min_reps', 8, 'max_reps', 12))), 'sent twice');
  -- A malformed id fails before anything is deleted.
  perform pg_temp.expect_error(a, format(v_save, v_re,
    '[{"min_reps":1,"max_reps":1},{"id":"abc","min_reps":1,"max_reps":1}]'),
    'invalid input syntax for type uuid');
  perform pg_temp.assert_eq('refused saves change nothing', pg_temp.scalar_as(a, format(v_shape, v_re)), v_before);
  perform pg_temp.assert_eq('the other exercise keeps its set', pg_temp.scalar_as(a, format(v_shape, v_re2)), '1:8-12:-');

  raise exception 'ROLLBACK_TEST: replace_routine_exercise_sets';
end;
$$;
