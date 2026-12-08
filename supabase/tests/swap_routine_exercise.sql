-- Swapping a routine exercise: the app updates gymbro_exercise_id on the same
-- routine_exercises row, as the signed-in owner. The owner can; the row keeps
-- its id, its position and every one of its sets. Another user changes nothing.
-- Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_ex uuid[];
  v_new uuid;
  v_target uuid;
  v_sets_before text;
  -- The same update the app sends, counting the rows it changed.
  v_swap text := $q$with u as (update public.routine_exercises set gymbro_exercise_id = %L where id = %L returning id) select count(*) from u$q$;
  v_rows text := $q$select string_agg(id || ':' || position || ':' || gymbro_exercise_id, ',' order by position) from public.routine_exercises where routine_id = %L$q$;
  v_sets text := $q$select string_agg(id || ':' || position || ':' || min_reps || '-' || max_reps || ':' || coalesce(weight::text, '-'), ',' order by position) from public.routine_exercise_sets where routine_exercise_id = %L$q$;
  v_rows_before text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Swap test', '#112233', null)$q$)::uuid;
  select array_agg(id) into v_ex from (select id from public.gymbro_exercises order by id limit 3) x;
  select id into v_new from public.gymbro_exercises where id <> all (v_ex) order by id limit 1;
  perform pg_temp.scalar_as(a,
    format($q$select count(*) from public.add_routine_exercises(%L, %L::uuid[])$q$, v_routine, v_ex));

  select id into v_target from public.routine_exercises where routine_id = v_routine and position = 2;
  perform pg_temp.assert_eq('the middle exercise exists', (v_target is not null)::text, 'true');

  -- Its own sets, with a range and weights, keeping the ids the exercise came with.
  perform pg_temp.scalar_as(a, format(
    $q$select count(*) from public.replace_routine_exercise_sets(%L, %L::jsonb)$q$, v_target,
    (select jsonb_agg(s) from (
       select (select id from public.routine_exercise_sets
                where routine_exercise_id = v_target and position = 1) as id,
              8 as min_reps, 12 as max_reps, 60 as weight
       union all select null, 10, 10, null
       union all select null, 6, 8, 72.5) s)));

  v_sets_before := pg_temp.scalar_as(a, format(v_sets, v_target));
  perform pg_temp.assert_eq('three sets saved', (select count(*) from public.routine_exercise_sets where routine_exercise_id = v_target)::text, '3');

  -- Another user's update reaches no row and changes nothing.
  v_rows_before := pg_temp.scalar_as(a, format(v_rows, v_routine));
  perform pg_temp.assert_eq('other user changes 0 rows',
    pg_temp.scalar_as(b, format(v_swap, v_new, v_target)), '0');
  perform pg_temp.assert_eq('rows unchanged after the other user',
    pg_temp.scalar_as(a, format(v_rows, v_routine)), v_rows_before);

  -- The owner swaps it: one row changed, same id and position, the new exercise.
  perform pg_temp.assert_eq('owner changes 1 row',
    pg_temp.scalar_as(a, format(v_swap, v_new, v_target)), '1');
  perform pg_temp.assert_eq('same row, same position, new exercise',
    (select id || ':' || position || ':' || gymbro_exercise_id from public.routine_exercises where id = v_target),
    v_target || ':2:' || v_new);
  perform pg_temp.assert_eq('the other exercises are untouched',
    (select string_agg(id || ':' || position || ':' || gymbro_exercise_id, ',' order by position)
       from public.routine_exercises where routine_id = v_routine and id <> v_target),
    (select string_agg(r, ',') from unnest(string_to_array(v_rows_before, ',')) r where r not like v_target || ':%'));

  -- Every set is still there, unchanged.
  perform pg_temp.assert_eq('sets kept',
    pg_temp.scalar_as(a, format(v_sets, v_target)), v_sets_before);

  raise exception 'ROLLBACK_TEST: swap_routine_exercise ok';
end $$;
