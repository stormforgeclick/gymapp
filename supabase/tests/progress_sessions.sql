-- get_progress_sessions() feeds the Progress dashboard: one row per finished
-- workout and exercise, with the sets that were really done. It only returns the
-- caller's own data and leans on RLS (it is SECURITY INVOKER). Needs _helpers.sql.
--   owner = a, another user = b, a user without workouts = c

-- Logs a workout for p_user. p_items is a json array of
--   {"exercise": <gymbro_exercises.id>, "sets": [{"weight": 60, "reps": 10, "done": true}, ...]}
-- A set may also carry "type" (normal, warmup, drop, failure); it is normal otherwise.
-- A workout is open while its rows are added (finished ones can't be changed), so
-- it is closed at the end; with p_finished = null it stays open.
create or replace function pg_temp.log_workout(p_user uuid, p_finished timestamptz, p_items jsonb)
returns uuid language plpgsql as $$
declare
  v_workout uuid;
  v_workout_exercise uuid;
  v_item jsonb;
  v_set jsonb;
  v_position int := 0;
  v_set_position int;
begin
  insert into public.workouts (user_id, started_at)
  values (p_user, coalesce(p_finished, now()) - interval '1 hour')
  returning id into v_workout;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_position := v_position + 1;
    insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
    values (v_workout, (v_item ->> 'exercise')::uuid, v_position)
    returning id into v_workout_exercise;

    v_set_position := 0;
    for v_set in select * from jsonb_array_elements(v_item -> 'sets') loop
      v_set_position := v_set_position + 1;
      insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed, set_type)
      values (v_workout_exercise, v_set_position,
              (v_set ->> 'weight')::numeric, (v_set ->> 'reps')::int, (v_set ->> 'done')::boolean,
              coalesce(v_set ->> 'type', 'normal')::public.workout_set_type);
    end loop;
  end loop;

  if p_finished is not null then
    update public.workouts set finished_at = p_finished where id = v_workout;
  end if;
  return v_workout;
end $$;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  e1 uuid;
  e2 uuid;
  e3 uuid;
  w1 uuid;
  w2 uuid;
  w_empty uuid;
  w_open uuid;
  w_types uuid;
  v_expected text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(c);
  perform pg_temp.make_user(d);

  select (array_agg(id order by id))[1], (array_agg(id order by id))[2], (array_agg(id order by id))[3]
    into e1, e2, e3
    from (select id from public.gymbro_exercises order by id limit 3) x;

  -- a's first workout: e1 has three valid sets and three that must not count
  -- (not done, done with 0 reps), and e2 has nothing done at all.
  w1 := pg_temp.log_workout(a, '2026-11-01 10:00+00', jsonb_build_array(
    jsonb_build_object('exercise', e1, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 60, 'reps', 10, 'done', true),
      jsonb_build_object('weight', 60, 'reps', 8, 'done', true),
      jsonb_build_object('weight', 70, 'reps', 5, 'done', false),
      jsonb_build_object('weight', 80, 'reps', 0, 'done', true),
      jsonb_build_object('weight', null, 'reps', 12, 'done', true))),
    jsonb_build_object('exercise', e2, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 50, 'reps', 10, 'done', false)))));

  -- Second workout lists e2 before e1, so the order inside a workout is by position.
  w2 := pg_temp.log_workout(a, '2026-11-08 10:00+00', jsonb_build_array(
    jsonb_build_object('exercise', e2, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 40, 'reps', 10, 'done', true))),
    jsonb_build_object('exercise', e1, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 65, 'reps', 8, 'done', true)))));

  -- Finished but nothing was done: it must not show up.
  w_empty := pg_temp.log_workout(a, '2026-11-09 10:00+00', jsonb_build_array(
    jsonb_build_object('exercise', e3, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 30, 'reps', 10, 'done', false)))));

  -- Still open: it does not count until it is finished.
  w_open := pg_temp.log_workout(a, null, jsonb_build_array(
    jsonb_build_object('exercise', e1, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 100, 'reps', 1, 'done', true)))));

  -- Someone else's heavy lift.
  perform pg_temp.log_workout(b, '2026-11-05 10:00+00', jsonb_build_array(
    jsonb_build_object('exercise', e1, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 200, 'reps', 1, 'done', true)))));

  -- Only finished workouts and exercises with a done set, one row each.
  perform pg_temp.assert_eq('rows for a',
    pg_temp.scalar_as(a, $q$select count(*) from public.get_progress_sessions('en')$q$), '3');
  perform pg_temp.assert_eq('the open workout is left out',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_progress_sessions('en') where workout_id = %L$q$, w_open)), '0');
  perform pg_temp.assert_eq('a finished workout with nothing done is left out',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_progress_sessions('en') where workout_id = %L$q$, w_empty)), '0');
  perform pg_temp.assert_eq('an exercise with no done set is left out',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_progress_sessions('en') where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e2)), '0');

  -- Oldest first, and by position inside a workout.
  perform pg_temp.assert_eq('order: finished_at, then position',
    pg_temp.scalar_as(a, $q$
      select string_agg(t.workout_id || '/' || t.gymbro_exercise_id, ' ' order by t.ord)
        from public.get_progress_sessions('en') with ordinality
          as t(workout_id, routine_id, started_at, finished_at, gymbro_exercise_id, name, muscle_group, sets, ord)$q$),
    format('%s/%s %s/%s %s/%s', w1, e1, w2, e2, w2, e1));

  -- Only the sets that count, in position order, keeping a missing weight as null.
  perform pg_temp.assert_eq('number of valid sets',
    pg_temp.scalar_as(a, format($q$select jsonb_array_length(sets)::text from public.get_progress_sessions('en')
      where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e1)), '3');
  perform pg_temp.assert_eq('sets keep position order',
    pg_temp.scalar_as(a, format($q$select (sets -> 0 ->> 'reps') || ',' || (sets -> 1 ->> 'reps') || ',' || (sets -> 2 ->> 'reps')
      from public.get_progress_sessions('en') where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e1)), '10,8,12');
  perform pg_temp.assert_eq('a weight is a number',
    pg_temp.scalar_as(a, format($q$select (sets -> 0 ->> 'weight')::numeric::text
      from public.get_progress_sessions('en') where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e1)), '60.00');
  perform pg_temp.assert_eq('a missing weight stays null',
    pg_temp.scalar_as(a, format($q$select jsonb_typeof(sets -> 2 -> 'weight')
      from public.get_progress_sessions('en') where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e1)), 'null');
  perform pg_temp.assert_eq('finished_at is the workout''s',
    pg_temp.scalar_as(a, format($q$select (finished_at = '2026-11-01 10:00+00')::text
      from public.get_progress_sessions('en') where workout_id = %L and gymbro_exercise_id = %L$q$, w1, e1)), 'true');

  -- Nobody sees anybody else's rows.
  perform pg_temp.assert_eq('rows for b',
    pg_temp.scalar_as(b, $q$select count(*) from public.get_progress_sessions('en')$q$), '1');
  perform pg_temp.assert_eq('b sees only b''s weight',
    pg_temp.scalar_as(b, $q$select (sets -> 0 ->> 'weight')::numeric::text from public.get_progress_sessions('en')$q$), '200.00');
  perform pg_temp.assert_eq('a user without workouts gets nothing',
    pg_temp.scalar_as(c, $q$select count(*) from public.get_progress_sessions('en')$q$), '0');

  -- Names come translated, like in get_workout_exercises, and Spanish is the default.
  select en.name_en into v_expected
    from public.gymbro_exercises ge join public.exercise_names en on en.id = ge.exercise_name_id
   where ge.id = e1;
  perform pg_temp.assert_eq('english name',
    pg_temp.scalar_as(a, format($q$select name from public.get_progress_sessions('en') where gymbro_exercise_id = %L limit 1$q$, e1)),
    v_expected);

  select coalesce(en.name_es, en.name_en) into v_expected
    from public.gymbro_exercises ge join public.exercise_names en on en.id = ge.exercise_name_id
   where ge.id = e1;
  perform pg_temp.assert_eq('spanish name',
    pg_temp.scalar_as(a, format($q$select name from public.get_progress_sessions('es') where gymbro_exercise_id = %L limit 1$q$, e1)),
    v_expected);
  perform pg_temp.assert_eq('spanish is the default language',
    pg_temp.scalar_as(a, format($q$select name from public.get_progress_sessions() where gymbro_exercise_id = %L limit 1$q$, e1)),
    v_expected);

  select coalesce(tg.name_es, tg.name_en, 'none') into v_expected
    from public.gymbro_exercises ge left join public.targets tg on tg.id = ge.target_id
   where ge.id = e1;
  perform pg_temp.assert_eq('muscle is the exercise''s target',
    pg_temp.scalar_as(a, format($q$select coalesce(muscle_group, 'none') from public.get_progress_sessions('es') where gymbro_exercise_id = %L limit 1$q$, e1)),
    v_expected);

  -- Set types, with their own user so the counts above stay as they are. A
  -- warm-up is not part of the work, so it counts for nothing; drop sets and
  -- sets to failure are work and count like normal ones.
  w_types := pg_temp.log_workout(d, '2026-11-10 10:00+00', jsonb_build_array(
    jsonb_build_object('exercise', e1, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 40, 'reps', 10, 'done', true, 'type', 'warmup'),
      jsonb_build_object('weight', 80, 'reps', 6, 'done', true, 'type', 'normal'),
      jsonb_build_object('weight', 80, 'reps', 5, 'done', true, 'type', 'failure'),
      jsonb_build_object('weight', 60, 'reps', 8, 'done', true, 'type', 'drop'))),
    jsonb_build_object('exercise', e2, 'sets', jsonb_build_array(
      jsonb_build_object('weight', 20, 'reps', 15, 'done', true, 'type', 'warmup')))));

  perform pg_temp.assert_eq('a warm-up is left out; normal, failure and drop sets count',
    pg_temp.scalar_as(d, format($q$select string_agg(s ->> 'reps', ',' order by n)
      from public.get_progress_sessions('en') p, jsonb_array_elements(p.sets) with ordinality as x(s, n)
      where p.workout_id = %L and p.gymbro_exercise_id = %L$q$, w_types, e1)), '6,5,8');
  perform pg_temp.assert_eq('an exercise with only warm-ups is left out',
    pg_temp.scalar_as(d, format($q$select count(*) from public.get_progress_sessions('en')
      where workout_id = %L and gymbro_exercise_id = %L$q$, w_types, e2)), '0');

  raise exception 'ROLLBACK_TEST: progress_sessions ok';
end $$;
