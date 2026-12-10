-- Helpers shared by the tests in this folder. Run this file first, in the same
-- session/transaction as the test (the Supabase MCP gets both concatenated).
-- Everything lives in pg_temp, so nothing is left in the database.
--
-- A test is one DO block that builds its own users and data, checks things as
-- those users (RLS and auth.uid() apply) and finishes with
--   raise exception 'ROLLBACK_TEST: ...'
-- so nothing is ever saved. An error that starts with ROLLBACK_TEST means
-- every check passed; any other error is a failure.

create or replace function pg_temp.make_user(p_id uuid) returns void
language plpgsql as $$
begin
  -- handle_new_user() creates the matching public.custom_users row.
  insert into auth.users (id, email, aud, role)
  values (p_id, p_id || '@test.invalid', 'authenticated', 'authenticated');
end $$;

-- Runs p_sql as the given user (null = anonymous) and returns the first column
-- of its first row as text. Always called from the default role, so the role
-- switch only lasts for this statement.
create or replace function pg_temp.scalar_as(p_uid uuid, p_sql text) returns text
language plpgsql as $$
declare v text;
begin
  if p_uid is null then
    perform set_config('request.jwt.claims', '', true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('role', 'anon', true);
  else
    perform set_config('request.jwt.claims',
      json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', p_uid::text, true);
    perform set_config('role', 'authenticated', true);
  end if;

  begin
    execute p_sql into v;
  exception when others then
    reset role;
    raise;
  end;

  reset role;
  return v;
end $$;

-- p_sql, run as the user, must fail with a message matching the regex.
create or replace function pg_temp.expect_error(p_uid uuid, p_sql text, p_pattern text) returns void
language plpgsql as $$
begin
  begin
    perform pg_temp.scalar_as(p_uid, p_sql);
  exception when others then
    if sqlerrm ~* p_pattern then return; end if;
    raise exception 'ASSERT FAILED: [%] raised [%], expected /%/', p_sql, sqlerrm, p_pattern;
  end;
  raise exception 'ASSERT FAILED: [%] did not fail, expected /%/', p_sql, p_pattern;
end $$;

create or replace function pg_temp.assert_eq(p_label text, p_actual text, p_expected text) returns void
language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception 'ASSERT FAILED: % (expected [%], got [%])', p_label, p_expected, p_actual;
  end if;
end $$;

-- A finished workout of p_owner with one exercise: one done set per time in
-- p_set_times (a null makes a done set with no time, as those logged before
-- completed_at existed) and one set left undone. Returns the workout's id.
create or replace function pg_temp.make_finished_workout(
  p_owner uuid, p_started timestamptz, p_finished timestamptz, p_set_times timestamptz[]
) returns uuid
language plpgsql as $$
declare
  v_workout uuid;
  v_exercise uuid;
  v_time timestamptz;
  v_position int := 0;
begin
  insert into public.workouts (user_id, started_at) values (p_owner, p_started) returning id into v_workout;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (v_workout, (select id from public.gymbro_exercises order by id limit 1), 1)
  returning id into v_exercise;
  -- Without the trigger, so a null stays null on a done set.
  alter table public.workout_sets disable trigger workout_sets_completed_at;
  foreach v_time in array p_set_times loop
    v_position := v_position + 1;
    insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed, completed_at)
    values (v_exercise, v_position, 60, 10, true, v_time);
  end loop;
  alter table public.workout_sets enable trigger workout_sets_completed_at;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (v_exercise, v_position + 1, 60, 10, false);
  update public.workouts set finished_at = p_finished where id = v_workout;
  return v_workout;
end $$;

-- A workout's times, in p_time_zone: "started|finished|set 1,set 2,...", by
-- position, with "null" for a set without a time.
create or replace function pg_temp.workout_times(p_workout uuid, p_time_zone text) returns text
language sql as $$
  select format('%s|%s|%s',
    to_char(w.started_at at time zone p_time_zone, 'YYYY-MM-DD HH24:MI'),
    coalesce(to_char(w.finished_at at time zone p_time_zone, 'YYYY-MM-DD HH24:MI'), 'null'),
    (select string_agg(coalesce(to_char(s.completed_at at time zone p_time_zone, 'YYYY-MM-DD HH24:MI'), 'null'),
                       ',' order by s.position)
       from public.workout_sets s
       join public.workout_exercises we on we.id = s.workout_exercise_id
      where we.workout_id = p_workout))
  from public.workouts w where w.id = p_workout;
$$;

-- The call the app makes to move a workout p_days days in p_time_zone: it sends
-- the started_at it last saw, here the one stored now (read as the default role).
create or replace function pg_temp.move_call(p_workout uuid, p_days int, p_time_zone text) returns text
language sql as $$
  select format('select public.move_finished_workout(%L, %s, %L, %L)', p_workout, p_days, p_time_zone,
                (select started_at from public.workouts where id = p_workout));
$$;
