-- The move's setting set by hand opens nothing to a signed-in user, an empty
-- time zone is refused, and an autumn clock change keeps the time of day.
do $$
declare a uuid := gen_random_uuid(); w uuid; w2 uuid; v_tz text := 'Europe/Madrid';
begin
  perform pg_temp.make_user(a);
  w  := pg_temp.make_finished_workout(a,'2026-10-23 19:00+02','2026-10-23 20:00+02',array['2026-10-23 19:30+02']::timestamptz[]);
  w2 := pg_temp.make_finished_workout(a,'2026-10-20 09:00+02','2026-10-20 10:00+02',array['2026-10-20 09:30+02']::timestamptz[]);
  perform set_config('gymbro.moving_workout', w::text, true);
  perform pg_temp.assert_eq('no reopen', pg_temp.scalar_as(a, format($q$with u as (update public.workouts set finished_at=null where id=%L returning 1) select count(*) from u$q$, w)), '0');
  perform pg_temp.expect_error(a, format($q$update public.workout_sets set completed=false where workout_exercise_id in (select id from public.workout_exercises where workout_id=%L)$q$, w), 'Finished workout sets cannot be modified');
  perform pg_temp.expect_error(a, format($q$update public.workout_sets set workout_exercise_id=(select id from public.workout_exercises where workout_id=%L) where workout_exercise_id in (select id from public.workout_exercises where workout_id=%L)$q$, w2, w), 'Finished workout sets cannot be modified');
  perform set_config('gymbro.moving_workout', '', true);
  perform pg_temp.expect_error(a, format('select public.move_finished_workout(%L, -1, %L)', w, ''), 'time zone');
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, 3, %L)', w, v_tz));
  perform pg_temp.assert_eq('autumn DST keeps time', pg_temp.workout_times(w, v_tz), '2026-10-26 19:00|2026-10-26 20:00|2026-10-26 19:30,null');
  raise exception 'ROLLBACK_TEST: move_workout_guard_bypass ok';
end $$;
