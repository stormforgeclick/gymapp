-- Sets have no type (20261208100000_drop_workout_set_type.sql): every logged set
-- is a working set. workout_sets has no set_type column, the workout_set_type
-- enum is gone, the workout screen reads sets without a type, and Progress counts
-- every done set with reps. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  e1 uuid;
  w uuid;
  we uuid;
begin
  perform pg_temp.make_user(a);
  select id into e1 from public.gymbro_exercises order by id limit 1;

  perform pg_temp.assert_eq('workout_sets has no set_type column',
    (select count(*)::text from information_schema.columns
      where table_schema = 'public' and table_name = 'workout_sets' and column_name = 'set_type'), '0');
  perform pg_temp.assert_eq('the workout_set_type enum is gone',
    (select count(*)::text from pg_type t join pg_namespace n on n.oid = t.typnamespace
      where n.nspname = 'public' and t.typname = 'workout_set_type'), '0');

  -- A workout with a done set, a set not marked as done and a done set without reps.
  insert into public.workouts (user_id, started_at) values (a, now() - interval '1 hour') returning id into w;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w, e1, 1) returning id into we;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed) values
    (we, 1, 40, 10, true),
    (we, 2, 80, 6, true),
    (we, 3, 80, 5, false),
    (we, 4, 60, 0, true),
    (we, 5, 60, 8, true);

  perform pg_temp.assert_eq('get_workout_exercises returns sets without a set_type key',
    pg_temp.scalar_as(a, format($q$
      select count(*) from public.get_workout_exercises(%L, 'en') x, jsonb_array_elements(x.sets) s
       where s ? 'set_type'$q$, w)), '0');
  perform pg_temp.assert_eq('get_workout_exercises still returns every set',
    pg_temp.scalar_as(a, format($q$
      select string_agg(s ->> 'position', ',' order by (s ->> 'position')::int)
        from public.get_workout_exercises(%L, 'en') x, jsonb_array_elements(x.sets) s$q$, w)),
    '1,2,3,4,5');

  update public.workouts set finished_at = now() where id = w;

  perform pg_temp.assert_eq('get_progress_sessions counts every done set with reps',
    pg_temp.scalar_as(a, format($q$
      select string_agg(format('%%s×%%s', s ->> 'weight', s ->> 'reps'), ',' order by n)
        from public.get_progress_sessions('en') p, jsonb_array_elements(p.sets) with ordinality as x(s, n)
       where p.workout_id = %L and p.gymbro_exercise_id = %L$q$, w, e1)),
    '40.00×10,80.00×6,60.00×8');

  raise exception 'ROLLBACK_TEST: no_set_type ok';
end $$;
