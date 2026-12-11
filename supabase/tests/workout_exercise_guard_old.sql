-- The finished-workout guard on workout_exercises looks at the workout a row
-- comes from (OLD) as well as the one it goes to (NEW), like the set guard: an
-- exercise of a finished workout can't be moved into an open one, so the
-- finished workout never loses an exercise that way. Edits of an open workout's
-- exercises still go through. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  e1 uuid;
  e2 uuid;
  w_done uuid;
  w_open uuid;
  we_done uuid;
  we_open uuid;
  v_before text;
  v_rows text := $q$select string_agg(id || ':' || workout_id || ':' || position, ',' order by id) from public.workout_exercises where workout_id in (%L, %L)$q$;
begin
  perform pg_temp.make_user(a);
  select (array_agg(id order by id))[1], (array_agg(id order by id))[2] into e1, e2
    from (select id from public.gymbro_exercises order by id limit 2) x;

  -- A finished workout with one exercise, and an open one (a person has one at most).
  w_done := pg_temp.make_finished_workout(a, '2026-12-01 10:00+00', '2026-12-01 11:00+00',
              array['2026-12-01 10:30+00']::timestamptz[]);
  we_done := (select id from public.workout_exercises where workout_id = w_done);
  insert into public.workouts (user_id, started_at) values (a, now()) returning id into w_open;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w_open, e1, 1) returning id into we_open;

  -- 1. Moving the finished workout's exercise into the open one is refused.
  v_before := pg_temp.scalar_as(a, format(v_rows, w_done, w_open));
  perform pg_temp.expect_error(a,
    format($q$with u as (update public.workout_exercises set workout_id = %L, position = 2 where id = %L returning 1) select count(*) from u$q$, w_open, we_done),
    'Finished workout exercises cannot be modified');
  perform pg_temp.assert_eq('the finished workout keeps its exercise',
    pg_temp.scalar_as(a, format(v_rows, w_done, w_open)), v_before);

  -- 2. Moving into the finished workout is still refused.
  perform pg_temp.expect_error(a,
    format($q$with u as (update public.workout_exercises set workout_id = %L, position = 2 where id = %L returning 1) select count(*) from u$q$, w_done, we_open),
    'Finished workout exercises cannot be modified');

  -- 3. An open workout's exercise can still be changed: its position, the exercise
  --    (a swap), or it is deleted.
  perform pg_temp.assert_eq('an open workout''s exercise changes position',
    pg_temp.scalar_as(a, format($q$with u as (update public.workout_exercises set position = 5 where id = %L returning 1) select count(*) from u$q$, we_open)), '1');
  perform pg_temp.assert_eq('an open workout''s exercise is swapped',
    pg_temp.scalar_as(a, format($q$with u as (update public.workout_exercises set gymbro_exercise_id = %L where id = %L returning 1) select count(*) from u$q$, e2, we_open)), '1');
  perform pg_temp.assert_eq('an open workout''s exercise is deleted',
    pg_temp.scalar_as(a, format($q$with d as (delete from public.workout_exercises where id = %L returning 1) select count(*) from d$q$, we_open)), '1');

  raise exception 'ROLLBACK_TEST: workout_exercise_guard_old ok';
end $$;
