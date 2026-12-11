-- A copy of someone else's routine or split carries only what the shared
-- preview (get_shared_routine_exercises) shows: no author's notes on the
-- exercises and no RIR on the sets. Positions, reps and weight do come along.
-- Copying your own routine or split is not sharing, so it keeps them.
-- Needs _helpers.sql.   author = a, importer = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_split uuid;
  v_target_split uuid;
  v_copy uuid;
  v_copy_split uuid;
  v_exercise uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  update public.custom_users set profile_privacy = 'public' where id = a;

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Notes test', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  select id into v_exercise from public.gymbro_exercises order by id limit 1;
  perform pg_temp.scalar_as(a,
    format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$, v_routine, v_exercise));
  update public.routine_exercises set notes = 'secret cue' where routine_id = v_routine;
  insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, rir, weight)
  select id, 100, 8, 12, 2, 50 from public.routine_exercises where routine_id = v_routine;
  update public.routine_exercise_sets set rir = 2
   where routine_exercise_id in (select id from public.routine_exercises where routine_id = v_routine);
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));

  -- import_routine by someone else.
  v_target_split := pg_temp.scalar_as(b, $q$select public.ensure_default_split()$q$)::uuid;
  v_copy := pg_temp.scalar_as(b,
    format($q$select public.import_routine(%L, %L)$q$, v_routine, v_target_split))::uuid;
  perform pg_temp.assert_eq('imported routine keeps its exercises',
    (select count(*)::text from public.routine_exercises where routine_id = v_copy), '1');
  perform pg_temp.assert_eq('imported routine has no author notes',
    (select count(*)::text from public.routine_exercises where routine_id = v_copy and notes is not null), '0');
  perform pg_temp.assert_eq('imported routine keeps the reps and weight',
    (select string_agg(format('%s-%s@%s', s.min_reps, s.max_reps, s.weight::int), ',' order by s.position)
       from public.routine_exercise_sets s join public.routine_exercises re on re.id = s.routine_exercise_id
      where re.routine_id = v_copy and s.position = 100), '8-12@50');
  perform pg_temp.assert_eq('imported routine has no RIR',
    (select count(*)::text from public.routine_exercise_sets s join public.routine_exercises re on re.id = s.routine_exercise_id
      where re.routine_id = v_copy and s.rir is not null), '0');

  -- import_split (clone_split_for_user) by someone else.
  v_copy_split := pg_temp.scalar_as(b, format($q$select public.import_split(%L, 'Copied split')$q$, v_split))::uuid;
  perform pg_temp.assert_eq('imported split keeps the exercises',
    (select count(*)::text from public.routine_exercises re join public.routines r on r.id = re.routine_id
      where r.split_id = v_copy_split), '1');
  perform pg_temp.assert_eq('imported split has no author notes',
    (select count(*)::text from public.routine_exercises re join public.routines r on r.id = re.routine_id
      where r.split_id = v_copy_split and re.notes is not null), '0');
  perform pg_temp.assert_eq('imported split keeps the sets',
    (select count(*)::text from public.routine_exercise_sets s
       join public.routine_exercises re on re.id = s.routine_exercise_id
       join public.routines r on r.id = re.routine_id
      where r.split_id = v_copy_split and s.position = 100 and s.min_reps = 8 and s.max_reps = 12 and s.weight = 50), '1');
  perform pg_temp.assert_eq('imported split has no RIR',
    (select count(*)::text from public.routine_exercise_sets s
       join public.routine_exercises re on re.id = s.routine_exercise_id
       join public.routines r on r.id = re.routine_id
      where r.split_id = v_copy_split and s.rir is not null), '0');

  -- The owner copying their own routine and split keeps notes and RIR.
  v_copy := pg_temp.scalar_as(a,
    format($q$select public.import_routine(%L, %L, 'Own copy')$q$, v_routine, v_split))::uuid;
  perform pg_temp.assert_eq('own routine copy keeps notes',
    (select string_agg(notes, ',') from public.routine_exercises where routine_id = v_copy), 'secret cue');
  perform pg_temp.assert_eq('own routine copy keeps RIR',
    (select count(*)::text from public.routine_exercise_sets s join public.routine_exercises re on re.id = s.routine_exercise_id
      where re.routine_id = v_copy and s.rir = 2 and s.position = 100), '1');
  -- The split now holds the original routine and that own copy: both come along.
  v_copy_split := pg_temp.scalar_as(a, format($q$select public.import_split(%L, 'Own split copy')$q$, v_split))::uuid;
  perform pg_temp.assert_eq('own split copy keeps notes and RIR',
    (select count(*)::text from public.routine_exercise_sets s
       join public.routine_exercises re on re.id = s.routine_exercise_id
       join public.routines r on r.id = re.routine_id
      where r.split_id = v_copy_split and re.notes = 'secret cue' and s.rir = 2 and s.position = 100), '2');

  raise exception 'ROLLBACK_TEST: share_copy_privacy ok';
end $$;
