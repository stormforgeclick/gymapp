-- When a set was done (20261211100000_workout_set_completed_at.sql): each set
-- keeps completed_at, the moment it was checked. The app sends the phone's time
-- with the check; an app that doesn't send it (an older binary) gets the
-- database's now(). Unchecking clears it, and editing a finished workout never
-- moves it. The screens that read sets (get_workout_exercises,
-- get_progress_sessions) return it with each set. Needs _helpers.sql.
--   owner = a

do $$
declare
  a uuid := gen_random_uuid();
  e1 uuid;
  w uuid;
  we uuid;
  s_old uuid;
  s_new uuid;
  s_legacy uuid;
  v_phone constant timestamptz := '2026-11-21 01:30+00';
begin
  perform pg_temp.make_user(a);
  select id into e1 from public.gymbro_exercises order by id limit 1;

  perform pg_temp.assert_eq('completed_at is a nullable timestamptz',
    (select data_type || '/' || is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'workout_sets' and column_name = 'completed_at'),
    'timestamp with time zone/YES');

  insert into public.workouts (user_id, started_at) values (a, now() - interval '1 hour') returning id into w;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (w, e1, 1) returning id into we;

  -- Inserting: a new set is pending, a set done without a time gets now(), a
  -- time that comes with it is kept, and a pending set never keeps one.
  perform pg_temp.assert_eq('a pending set has no time',
    pg_temp.scalar_as(a, format($q$insert into public.workout_sets (workout_exercise_id, position, completed)
      values (%L, 1, false) returning coalesce(completed_at::text, 'null')$q$, we)), 'null');
  perform pg_temp.assert_eq('a set inserted done without a time gets now()',
    pg_temp.scalar_as(a, format($q$insert into public.workout_sets (workout_exercise_id, position, completed)
      values (%L, 2, true) returning (completed_at = now())::text$q$, we)), 'true');
  perform pg_temp.assert_eq('a set inserted done keeps the time it comes with',
    pg_temp.scalar_as(a, format($q$insert into public.workout_sets (workout_exercise_id, position, completed, completed_at)
      values (%L, 3, true, %L) returning completed_at::text$q$, we, v_phone)), v_phone::text);
  perform pg_temp.assert_eq('a set inserted pending drops a time',
    pg_temp.scalar_as(a, format($q$insert into public.workout_sets (workout_exercise_id, position, completed, completed_at)
      values (%L, 4, false, %L) returning coalesce(completed_at::text, 'null')$q$, we, v_phone)), 'null');

  select id into s_old from public.workout_sets where workout_exercise_id = we and position = 1;
  insert into public.workout_sets (workout_exercise_id, position) values (we, 5) returning id into s_new;

  -- Checking: an old app sends only the mark and gets now(); the new app sends its own time.
  perform pg_temp.assert_eq('checked without a time (old app) gets now()',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = true where id = %L
      returning (completed_at = now())::text$q$, s_old)), 'true');
  perform pg_temp.assert_eq('checked with the phone''s time keeps it',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = true, completed_at = %L where id = %L
      returning completed_at::text$q$, v_phone, s_new)), v_phone::text);

  -- Later changes of an open workout don't move it: a new weight, or the mark sent again.
  perform pg_temp.assert_eq('a new weight keeps the time',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set weight = 80 where id = %L
      returning completed_at::text$q$, s_new)), v_phone::text);
  perform pg_temp.assert_eq('the mark sent again without a time keeps it',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = true where id = %L
      returning completed_at::text$q$, s_new)), v_phone::text);

  -- Unchecking clears it, whatever comes with it.
  perform pg_temp.assert_eq('unchecking clears the time',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = false where id = %L
      returning coalesce(completed_at::text, 'null')$q$, s_old)), 'null');
  perform pg_temp.assert_eq('unchecking with a time still clears it',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = false, completed_at = %L where id = %L
      returning coalesce(completed_at::text, 'null')$q$, v_phone, s_old)), 'null');
  perform pg_temp.assert_eq('checking again gets a new time',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set completed = true where id = %L
      returning (completed_at = now())::text$q$, s_old)), 'true');

  -- A set done before the column existed has no time, and keeps none (no backfill).
  alter table public.workout_sets disable trigger workout_sets_completed_at;
  insert into public.workout_sets (workout_exercise_id, position, completed, completed_at)
  values (we, 6, true, null) returning id into s_legacy;
  alter table public.workout_sets enable trigger workout_sets_completed_at;
  perform pg_temp.assert_eq('an old done set edited keeps no time',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set reps = 7 where id = %L
      returning coalesce(completed_at::text, 'null')$q$, s_legacy)), 'null');

  -- The screens read it with each set.
  perform pg_temp.assert_eq('get_workout_exercises returns the time of each set',
    pg_temp.scalar_as(a, format($q$
      select string_agg(s ->> 'position' || '=' || coalesce((s ->> 'completed_at')::timestamptz::text, 'null'), ','
                        order by (s ->> 'position')::int)
        from public.get_workout_exercises(%L, 'en') x, jsonb_array_elements(x.sets) s$q$, w)),
    format('1=%s,2=%s,3=%s,4=null,5=%s,6=null', now(), now(), v_phone, v_phone));

  update public.workout_sets set reps = 10 where workout_exercise_id = we and reps is null;
  update public.workouts set finished_at = now() where id = w;

  perform pg_temp.assert_eq('get_progress_sessions returns the time of each done set',
    pg_temp.scalar_as(a, format($q$
      select string_agg(coalesce((s ->> 'completed_at')::timestamptz::text, 'null'), ',' order by n)
        from public.get_progress_sessions('en') p, jsonb_array_elements(p.sets) with ordinality as x(s, n)
       where p.workout_id = %L$q$, w)),
    format('%s,%s,%s,%s,null', now(), now(), v_phone, v_phone));

  -- Editing a finished workout keeps the time, and the time itself can't be changed.
  perform pg_temp.assert_eq('a corrected weight on a finished workout keeps the time',
    pg_temp.scalar_as(a, format($q$update public.workout_sets set weight = 90 where id = %L
      returning completed_at::text$q$, s_new)), v_phone::text);
  perform pg_temp.expect_error(a,
    format($q$update public.workout_sets set completed_at = now() where id = %L returning id$q$, s_new),
    'Finished workout sets cannot be modified');

  raise exception 'ROLLBACK_TEST: set_completed_at ok';
end $$;
