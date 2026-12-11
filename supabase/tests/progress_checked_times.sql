-- get_progress_sessions() also returns, on every row, checked_times: when each
-- checked set of the whole workout was checked (every exercise, with or without
-- reps), oldest first, so the app picks the workout's day from all of them as
-- History does. The sets it counts (done with reps > 0) stay as they were.
-- Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  e1 uuid;
  e2 uuid;
  w uuid;
  we1 uuid;
  we2 uuid;
  w_old uuid;
begin
  perform pg_temp.make_user(a);
  select (array_agg(id order by id))[1], (array_agg(id order by id))[2] into e1, e2
    from (select id from public.gymbro_exercises order by id limit 2) x;

  -- e1: one counted set on the 1st. e2: checked sets with 0 reps and no reps on
  -- the 2nd, a set not done, and a checked one logged before times were kept.
  insert into public.workouts (user_id, started_at) values (a, '2026-12-01 23:00+00') returning id into w;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position) values (w, e1, 1) returning id into we1;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position) values (w, e2, 2) returning id into we2;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed, completed_at) values
    (we1, 1, 60, 10, true, '2026-12-01 23:50+00'),
    (we2, 1, 40, 0, true, '2026-12-02 00:20+00'),
    (we2, 2, 40, null, true, '2026-12-02 00:10+00'),
    (we2, 3, 40, 8, false, null);
  alter table public.workout_sets disable trigger workout_sets_completed_at;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed, completed_at)
  values (we2, 4, 40, 0, true, null);
  alter table public.workout_sets enable trigger workout_sets_completed_at;
  update public.workouts set finished_at = '2026-12-02 00:30+00' where id = w;

  -- Only e1 has a set that counts: one row, with one set, as before.
  perform pg_temp.assert_eq('one row for the workout',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_progress_sessions('en') where workout_id = %L$q$, w)), '1');
  perform pg_temp.assert_eq('the counted sets stay as they were',
    pg_temp.scalar_as(a, format($q$select sets::text from public.get_progress_sessions('en') where workout_id = %L$q$, w)),
    (select jsonb_build_array(jsonb_build_object('weight', 60.00, 'reps', 10, 'completed_at', '2026-12-01 23:50+00'::timestamptz))::text));

  -- Every checked set's time, of every exercise, oldest first; none for the undone set or a set without time.
  perform pg_temp.assert_eq('checked_times has every checked set of the workout',
    pg_temp.scalar_as(a, format($q$select (select string_agg(to_char((t #>> '{}')::timestamptz at time zone 'UTC', 'DD HH24:MI'), ',' order by o)
      from jsonb_array_elements(checked_times) with ordinality as x(t, o))
      from public.get_progress_sessions('en') where workout_id = %L$q$, w)),
    '01 23:50,02 00:10,02 00:20');

  -- A workout whose sets have no time gets an empty list, not null.
  w_old := pg_temp.make_finished_workout(a, '2026-11-01 10:00+00', '2026-11-01 11:00+00', array[null]::timestamptz[]);
  perform pg_temp.assert_eq('no times is an empty list',
    pg_temp.scalar_as(a, format($q$select checked_times::text from public.get_progress_sessions('en') where workout_id = %L$q$, w_old)), '[]');

  raise exception 'ROLLBACK_TEST: progress_checked_times ok';
end $$;
