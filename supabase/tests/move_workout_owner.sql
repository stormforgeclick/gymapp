-- Moving a finished workout to another day (move_finished_workout): its owner
-- moves the whole workout by whole days in the phone's time zone. started_at,
-- finished_at and the time of every done set move together and keep their time
-- of day, even across a clock change. Other workouts don't move, and the
-- finished-workout guards stay closed for anything else. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
  w_other uuid;
  v_other text;
  v_tz constant text := 'Europe/Madrid';
begin
  perform pg_temp.make_user(a);

  -- Friday 27 March 2026, Madrid: 19:00 to 20:10, before the clocks go forward (29 March).
  w := pg_temp.make_finished_workout(a, '2026-03-27 19:00+01', '2026-03-27 20:10+01',
         array['2026-03-27 19:10+01', '2026-03-27 19:40+01']::timestamptz[]);
  w_other := pg_temp.make_finished_workout(a, '2026-03-20 09:00+01', '2026-03-20 10:00+01',
         array['2026-03-20 09:30+01']::timestamptz[]);
  v_other := pg_temp.workout_times(w_other, v_tz);

  -- A week later, after the change: the same times of day in Madrid.
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, 7, %L)', w, v_tz));
  perform pg_temp.assert_eq('the whole workout moves 7 days and keeps its times of day',
    pg_temp.workout_times(w, v_tz),
    '2026-04-03 19:00|2026-04-03 20:10|2026-04-03 19:10,2026-04-03 19:40,null');
  perform pg_temp.assert_eq('it is still finished',
    (select (finished_at is not null)::text from public.workouts where id = w), 'true');

  -- Back three days.
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, -3, %L)', w, v_tz));
  perform pg_temp.assert_eq('it moves back too',
    pg_temp.workout_times(w, v_tz),
    '2026-03-31 19:00|2026-03-31 20:10|2026-03-31 19:10,2026-03-31 19:40,null');

  -- Zero days changes nothing.
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, 0, %L)', w, v_tz));
  perform pg_temp.assert_eq('zero days changes nothing',
    pg_temp.workout_times(w, v_tz),
    '2026-03-31 19:00|2026-03-31 20:10|2026-03-31 19:10,2026-03-31 19:40,null');

  perform pg_temp.assert_eq('the other workout did not move', pg_temp.workout_times(w_other, v_tz), v_other);

  -- Nothing else opens up: the owner still can't change the times directly...
  perform pg_temp.expect_error(a,
    format($q$update public.workout_sets set completed_at = now()
      where workout_exercise_id in (select id from public.workout_exercises where workout_id = %L)$q$, w),
    'Finished workout sets cannot be modified');
  perform pg_temp.assert_eq('the owner cannot update the finished workout row',
    pg_temp.scalar_as(a, format($q$with u as (update public.workouts set started_at = now() where id = %L returning 1)
      select count(*) from u$q$, w)), '0');
  -- ...not even naming the workout in the setting the move uses...
  perform set_config('gymbro.moving_workout', w::text, true);
  perform pg_temp.expect_error(a,
    format($q$update public.workout_sets set completed_at = now()
      where workout_exercise_id in (select id from public.workout_exercises where workout_id = %L)$q$, w),
    'Finished workout sets cannot be modified');
  perform pg_temp.assert_eq('the owner cannot update the finished workout row with the setting either',
    pg_temp.scalar_as(a, format($q$with u as (update public.workouts set started_at = now() where id = %L returning 1)
      select count(*) from u$q$, w)), '0');
  perform set_config('gymbro.moving_workout', '', true);
  -- ...and the database owner, outside the move, can't either: the move leaves the setting empty.
  perform pg_temp.assert_eq('the move leaves the setting empty',
    coalesce(current_setting('gymbro.moving_workout', true), ''), '');
  begin
    update public.workouts set started_at = started_at - interval '1 day' where id = w;
    raise exception 'ASSERT FAILED: a finished workout was changed outside the move';
  exception when others then
    if sqlerrm !~ 'Finished workouts cannot be modified' then raise; end if;
  end;
  -- The move only shifts times: reopening is still refused, even inside it.
  perform set_config('gymbro.moving_workout', w::text, true);
  begin
    update public.workouts set finished_at = null where id = w;
    raise exception 'ASSERT FAILED: a finished workout was reopened';
  exception when others then
    if sqlerrm !~ 'Finished workouts cannot be modified' then raise; end if;
  end;
  begin
    update public.workout_sets set reps = 1, completed_at = now()
     where workout_exercise_id in (select id from public.workout_exercises where workout_id = w);
    raise exception 'ASSERT FAILED: a finished set changed more than its time';
  exception when others then
    if sqlerrm !~ 'Finished workout sets cannot be modified' then raise; end if;
  end;
  perform set_config('gymbro.moving_workout', '', true);

  raise exception 'ROLLBACK_TEST: move_workout_owner ok';
end $$;
