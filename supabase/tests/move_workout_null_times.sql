-- Moving a finished workout (move_finished_workout): a set with no time (left
-- undone, or done before completed_at existed) keeps no time; the sets with one
-- move with the workout. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
begin
  perform pg_temp.make_user(a);
  -- 1 Dec 2026 in UTC: one set with a time, one done set without one, and the undone set.
  w := pg_temp.make_finished_workout(a, '2026-12-01 10:00+00', '2026-12-01 11:00+00',
         array['2026-12-01 10:30+00', null]::timestamptz[]);

  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, -2, %L)', w, 'UTC'));
  perform pg_temp.assert_eq('the sets without a time keep none',
    pg_temp.workout_times(w, 'UTC'),
    '2026-11-29 10:00|2026-11-29 11:00|2026-11-29 10:30,null,null');
  perform pg_temp.assert_eq('the done marks did not change',
    (select string_agg(s.completed::text, ',' order by s.position)
       from public.workout_sets s join public.workout_exercises we on we.id = s.workout_exercise_id
      where we.workout_id = w), 'true,true,false');

  raise exception 'ROLLBACK_TEST: move_workout_null_times ok';
end $$;
