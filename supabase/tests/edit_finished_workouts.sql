-- A finished workout can still be corrected by its owner: the weight, reps and
-- type of a set, deleting a set, or deleting the whole workout. Everything else
-- stays fixed: no new sets or exercises, no moving a set, no changing its done
-- mark and no reopening the workout. Nobody else can touch it. Needs _helpers.sql.
--   owner = a, another user = b

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  e1 uuid;
  e2 uuid;
  w uuid;
  we1 uuid;
  we2 uuid;
  s1 uuid;
  s2 uuid;
  s3 uuid;
  w_open uuid;
  we_open uuid;
  s_open uuid;
  v_state text;
  v_snapshot text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  select id into e1 from public.gymbro_exercises order by id limit 1;
  select id into e2 from public.gymbro_exercises order by id offset 1 limit 1;

  -- A finished workout: one exercise with three done sets, another with one.
  insert into public.workouts (user_id, started_at) values (a, now() - interval '1 hour') returning id into w;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w, e1, 1) returning id into we1;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w, e2, 2) returning id into we2;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (we1, 1, 60, 10, true) returning id into s1;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (we1, 2, 60, 8, true) returning id into s2;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (we1, 3, 50, 6, true) returning id into s3;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (we2, 1, 20, 12, true);
  update public.workouts set finished_at = now() where id = w;

  -- And the workout the owner has open now.
  insert into public.workouts (user_id, started_at) values (a, now()) returning id into w_open;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w_open, e1, 1) returning id into we_open;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps)
  values (we_open, 1, 40, 10) returning id into s_open;

  -- 1. The owner corrects weight, reps and type.
  perform pg_temp.assert_eq('the owner edits weight, reps and type of a finished set',
    pg_temp.scalar_as(a, format($q$
      with changed as (
        update public.workout_sets set weight = 62.5, reps = 9, set_type = 'failure'
         where id = %L returning 1)
      select count(*) from changed$q$, s1)), '1');
  perform pg_temp.assert_eq('the edited set has the new values',
    (select format('%s|%s|%s|%s|%s', weight, reps, set_type, completed, position)
       from public.workout_sets where id = s1),
    '62.50|9|failure|t|1');

  -- What a rejected attempt must leave untouched.
  v_snapshot := (select string_agg(format('%s|%s|%s|%s|%s|%s|%s',
                   id, workout_exercise_id, position, weight, reps, completed, set_type), ',' order by id)
                   from public.workout_sets where workout_exercise_id in (we1, we2, we_open));

  -- 2. Everything else about a finished set stays fixed.
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set completed = false where id = %L$q$, s1),
    'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set weight = 70, completed = false where id = %L$q$, s1),
    'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set position = 9 where id = %L$q$, s1),
    'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set workout_exercise_id = %L where id = %L$q$, we2, s1),
    'Finished workout sets cannot be modified');
  -- Nor can a set leave the finished workout for the open one.
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set workout_exercise_id = %L, position = 2 where id = %L$q$, we_open, s1),
    'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set id = gen_random_uuid() where id = %L$q$, s1),
    'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$insert into public.workout_sets (workout_exercise_id, position, weight, reps) values (%L, 4, 60, 5)$q$, we1),
    'Finished workout sets cannot be modified');
  -- A set of the open workout can't move into the finished one either.
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_sets set workout_exercise_id = %L, position = 9 where id = %L$q$, we1, s_open),
    'Finished workout sets cannot be modified');
  -- Nor can another user add a set to it (the guard or RLS stops it first).
  perform pg_temp.expect_error(b, format(
    $q$insert into public.workout_sets (workout_exercise_id, position) values (%L, 9)$q$, we1),
    'row-level security|Finished workout sets cannot be modified');
  perform pg_temp.assert_eq('rejected changes leave every set as it was',
    (select string_agg(format('%s|%s|%s|%s|%s|%s|%s',
       id, workout_exercise_id, position, weight, reps, completed, set_type), ',' order by id)
       from public.workout_sets where workout_exercise_id in (we1, we2, we_open)),
    v_snapshot);

  -- 3. Exercises of a finished workout can't be changed directly.
  perform pg_temp.expect_error(a, format(
    $q$delete from public.workout_exercises where id = %L$q$, we2),
    'Finished workout exercises cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$insert into public.workout_exercises (workout_id, gymbro_exercise_id, position) values (%L, %L, 3)$q$, w, e1),
    'Finished workout exercises cannot be modified');
  perform pg_temp.expect_error(a, format(
    $q$update public.workout_exercises set position = 9 where id = %L$q$, we2),
    'Finished workout exercises cannot be modified');
  perform pg_temp.assert_eq('the exercise and its set are still there',
    (select count(*)::text from public.workout_exercises we
       join public.workout_sets s on s.workout_exercise_id = we.id where we.id = we2), '1');
  perform pg_temp.assert_eq('the workout keeps its two exercises',
    (select count(*)::text from public.workout_exercises where workout_id = w), '2');

  -- 4. The workout itself can't be reopened: the owner's update matches nothing,
  -- and the trigger refuses it even past RLS.
  v_state := (select finished_at::text from public.workouts where id = w);
  perform pg_temp.assert_eq('the owner cannot reopen a finished workout',
    pg_temp.scalar_as(a, format($q$
      with changed as (update public.workouts set finished_at = null where id = %L returning 1)
      select count(*) from changed$q$, w)), '0');
  begin
    update public.workouts set finished_at = null where id = w;
    raise exception 'ASSERT FAILED: reopening a finished workout did not fail';
  exception when others then
    if sqlerrm !~ 'Finished workouts cannot be modified' then raise; end if;
  end;
  perform pg_temp.assert_eq('the workout is still finished',
    (select finished_at::text from public.workouts where id = w), v_state);

  -- 5. Another user can do nothing.
  perform pg_temp.assert_eq('another user updates no set',
    pg_temp.scalar_as(b, format($q$
      with changed as (update public.workout_sets set weight = 1 where id = %L returning 1)
      select count(*) from changed$q$, s1)), '0');
  perform pg_temp.assert_eq('another user deletes no set',
    pg_temp.scalar_as(b, format($q$
      with gone as (delete from public.workout_sets where id = %L returning 1)
      select count(*) from gone$q$, s3)), '0');
  perform pg_temp.assert_eq('another user deletes no workout',
    pg_temp.scalar_as(b, format($q$
      with gone as (delete from public.workouts where id = %L returning 1)
      select count(*) from gone$q$, w)), '0');
  perform pg_temp.assert_eq('another user changed nothing',
    (select string_agg(format('%s|%s|%s|%s|%s|%s|%s',
       id, workout_exercise_id, position, weight, reps, completed, set_type), ',' order by id)
       from public.workout_sets where workout_exercise_id in (we1, we2, we_open)),
    v_snapshot);
  perform pg_temp.assert_eq('the workout is still there',
    (select count(*)::text from public.workouts where id = w), '1');

  -- 6. The owner deletes a set of the finished workout.
  perform pg_temp.assert_eq('the owner deletes a finished set',
    pg_temp.scalar_as(a, format($q$
      with gone as (delete from public.workout_sets where id = %L returning 1)
      select count(*) from gone$q$, s2)), '1');
  perform pg_temp.assert_eq('the deleted set is gone',
    (select count(*)::text from public.workout_sets where id = s2), '0');

  -- 7. Progress reads the corrected workout: the new weight, without the deleted set.
  perform pg_temp.assert_eq('get_progress_sessions shows the edited and deleted sets',
    pg_temp.scalar_as(a, format($q$
      select string_agg(format('%%s×%%s', s ->> 'weight', s ->> 'reps'), ',')
        from public.get_progress_sessions('en') p, jsonb_array_elements(p.sets) s
       where p.workout_id = %L and p.gymbro_exercise_id = %L$q$, w, e1)),
    '62.50×9,50.00×6');

  -- 8. The open workout works as before.
  perform pg_temp.assert_eq('a set of the open workout can be marked done',
    pg_temp.scalar_as(a, format($q$
      with changed as (update public.workout_sets set completed = true where id = %L returning 1)
      select count(*) from changed$q$, s_open)), '1');
  perform pg_temp.assert_eq('a set can be added to the open workout',
    pg_temp.scalar_as(a, format($q$
      with added as (insert into public.workout_sets (workout_exercise_id, position) values (%L, 2) returning 1)
      select count(*) from added$q$, we_open)), '1');

  -- 9. The owner deletes the whole finished workout; its exercises and sets go with it.
  perform pg_temp.assert_eq('the owner deletes a finished workout',
    pg_temp.scalar_as(a, format($q$
      with gone as (delete from public.workouts where id = %L returning 1)
      select count(*) from gone$q$, w)), '1');
  perform pg_temp.assert_eq('the workout is gone',
    (select count(*)::text from public.workouts where id = w), '0');
  perform pg_temp.assert_eq('its exercises are gone',
    (select count(*)::text from public.workout_exercises where id in (we1, we2)), '0');
  perform pg_temp.assert_eq('its sets are gone',
    (select count(*)::text from public.workout_sets where workout_exercise_id in (we1, we2)), '0');
  perform pg_temp.assert_eq('the open workout is untouched',
    (select count(*)::text from public.workout_sets where workout_exercise_id = we_open), '2');

  -- 10. The owner can still discard the open one.
  perform pg_temp.assert_eq('the owner discards the open workout',
    pg_temp.scalar_as(a, format($q$
      with gone as (delete from public.workouts where id = %L returning 1)
      select count(*) from gone$q$, w_open)), '1');

  raise exception 'ROLLBACK_TEST: edit_finished_workouts ok';
end $$;
