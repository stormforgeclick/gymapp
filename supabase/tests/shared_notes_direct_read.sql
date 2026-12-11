-- The author's notes and RIR stay out of reach of anyone they share a routine
-- with, also through the REST API: a viewer reads no row of routine_exercises
-- or routine_exercise_sets directly, only what the shared preview
-- (get_shared_routine_exercises) shows. The owner still reads them directly.
-- Needs _helpers.sql.   author = a, viewer = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_split uuid;
  v_exercise uuid;
  v_routine_exercise uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  update public.custom_users set profile_privacy = 'public' where id = a;

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Notes direct read', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  select id into v_exercise from public.gymbro_exercises order by id limit 1;
  perform pg_temp.scalar_as(a,
    format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$, v_routine, v_exercise));
  select id into v_routine_exercise from public.routine_exercises where routine_id = v_routine;
  update public.routine_exercises set notes = 'N' where id = v_routine_exercise;
  update public.routine_exercise_sets set rir = 2 where routine_exercise_id = v_routine_exercise;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));

  -- The viewer reads neither the notes nor the RIR directly.
  perform pg_temp.assert_eq('notes read directly by the viewer',
    pg_temp.scalar_as(b, format(
      $q$select count(*) filter (where notes is not null) from public.routine_exercises where routine_id = %L$q$,
      v_routine)), '0');
  perform pg_temp.assert_eq('RIR read directly by the viewer',
    pg_temp.scalar_as(b, format(
      $q$select count(*) filter (where rir is not null) from public.routine_exercise_sets where routine_exercise_id = %L$q$,
      v_routine_exercise)), '0');
  perform pg_temp.assert_eq('exercise rows read directly by the viewer',
    pg_temp.scalar_as(b, format($q$select count(*) from public.routine_exercises where routine_id = %L$q$, v_routine)), '0');
  perform pg_temp.assert_eq('set rows read directly by the viewer',
    pg_temp.scalar_as(b, format(
      $q$select count(*) from public.routine_exercise_sets where routine_exercise_id = %L$q$, v_routine_exercise)), '0');

  -- The shared preview still shows the exercise, its reps and weight.
  perform pg_temp.assert_eq('the shared preview still shows the exercise',
    pg_temp.scalar_as(b, format(
      $q$select string_agg(gymbro_exercise_id::text || ':' || jsonb_array_length(sets), ',')
           from public.get_shared_routine_exercises(%L, 'en')$q$, v_routine)),
    v_exercise::text || ':1');

  -- The owner still reads the notes and the RIR directly.
  perform pg_temp.assert_eq('the owner reads the notes',
    pg_temp.scalar_as(a, format($q$select string_agg(notes, ',') from public.routine_exercises where routine_id = %L$q$, v_routine)),
    'N');
  perform pg_temp.assert_eq('the owner reads the RIR',
    pg_temp.scalar_as(a, format(
      $q$select string_agg(trim_scale(rir)::text, ',') from public.routine_exercise_sets where routine_exercise_id = %L$q$, v_routine_exercise)),
    '2');

  raise exception 'ROLLBACK_TEST: shared_notes_direct_read ok';
end $$;
