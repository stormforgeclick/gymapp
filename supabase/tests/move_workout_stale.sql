-- Moving a finished workout (move_finished_workout) is safe to send again. The
-- app sends the started_at it saw; if the workout no longer starts then (the
-- first try was saved but its answer was lost, or a second tap), the move is
-- refused with its own code, PT409, which PostgREST answers as HTTP 409 (a 4xx,
-- not a 500), and nothing changes. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  w uuid;
  v_seen timestamptz;
  v_moved text;
  v_state text;
begin
  perform pg_temp.make_user(a);
  w := pg_temp.make_finished_workout(a, '2026-12-01 10:00+00', '2026-12-01 11:00+00',
         array['2026-12-01 10:30+00']::timestamptz[]);
  v_seen := (select started_at from public.workouts where id = w);

  -- The first try is saved.
  perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, -2, %L, %L)', w, 'UTC', v_seen));
  v_moved := pg_temp.workout_times(w, 'UTC');
  perform pg_temp.assert_eq('the first try moves it',
    v_moved, '2026-11-29 10:00|2026-11-29 11:00|2026-11-29 10:30,null');

  -- The same move again, with the start the app saw before: refused, with its code.
  perform pg_temp.expect_error(a,
    format('select public.move_finished_workout(%L, -2, %L, %L)', w, 'UTC', v_seen),
    'workout was already moved');
  begin
    perform pg_temp.scalar_as(a, format('select public.move_finished_workout(%L, -2, %L, %L)', w, 'UTC', v_seen));
  exception when others then
    v_state := sqlstate;
  end;
  -- PostgREST turns a PTxxx code into that HTTP status: 409 Conflict.
  perform pg_temp.assert_eq('the refusal has its own code, sent as HTTP 409', v_state, 'PT409');
  perform pg_temp.assert_eq('a repeat with the old start changes nothing', pg_temp.workout_times(w, 'UTC'), v_moved);

  -- Even a move by 0 days checks it.
  perform pg_temp.expect_error(a,
    format('select public.move_finished_workout(%L, 0, %L, %L)', w, 'UTC', v_seen),
    'workout was already moved');

  -- With the start it has now, it moves again.
  perform pg_temp.scalar_as(a, pg_temp.move_call(w, 1, 'UTC'));
  perform pg_temp.assert_eq('with the current start it moves',
    pg_temp.workout_times(w, 'UTC'), '2026-11-30 10:00|2026-11-30 11:00|2026-11-30 10:30,null');

  raise exception 'ROLLBACK_TEST: move_workout_stale ok';
end $$;
