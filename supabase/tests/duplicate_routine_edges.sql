-- duplicate_routine edge cases (verifier probes P1-P10): every column copied,
-- no source link, refusals leave data unchanged, contiguous positions.
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); g uuid[];
  s1 uuid; sb uuid; r1 uuid; r2 uuid; r3 uuid; rb uuid; rc uuid; c uuid; e uuid; v_hash text;
begin
  select array_agg(id order by id) into g from (select id from public.gymbro_exercises order by id limit 3) x;
  perform pg_temp.make_user(a); perform pg_temp.make_user(b);
  perform pg_temp.assert_eq('secdef+search_path',
    (select format('%s|%s', prosecdef, proconfig) from pg_proc where oid = 'public.duplicate_routine(uuid,text)'::regprocedure),
    't|{"search_path=\"\""}');
  perform pg_temp.assert_eq('same grants as update_routine_copy',
    (select proacl::text from pg_proc where oid='public.duplicate_routine(uuid,text)'::regprocedure),
    (select proacl::text from pg_proc where oid='public.update_routine_copy(uuid,timestamptz)'::regprocedure));
  r1 := pg_temp.scalar_as(a, $q$select id from public.create_routine('A', '#111111', null)$q$)::uuid;
  select split_id into s1 from public.routines where id = r1;
  r2 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('B', null, %L)$q$, s1))::uuid;
  r3 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('C', '#333333', %L)$q$, s1))::uuid;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L,%L,%L]::uuid[])$q$, r1, g[1], g[2], g[1]));
  update public.routine_exercise_sets set min_reps = null, max_reps = null, weight = 0, rir = 0
   where routine_exercise_id = (select id from public.routine_exercises where routine_id = r1 and position = 3);
  delete from public.routine_exercise_sets where routine_exercise_id = (select id from public.routine_exercises where routine_id = r1 and position = 2);
  update public.routine_exercises set notes = 'n3' where routine_id = r1 and position = 3;
  -- The original stays locked until the copy commits, so another session can
  -- not archive or move it meanwhile (the race itself needs two sessions; here
  -- the row lock shows as the routine's xmax, 0 before the call).
  perform pg_temp.assert_eq('original unlocked before', (select xmax::text from public.routines where id = r2), '0');
  rc := pg_temp.scalar_as(a, format($q$select id from public.duplicate_routine(%L, null)$q$, r2))::uuid;
  perform pg_temp.assert_eq('original locked by the copy', (select (xmax::text <> '0')::text from public.routines where id = r2), 'true');
  perform pg_temp.assert_eq('null color, empty routine',
    (select format('%s|%s|%s|%s', name, color is null, position, (select count(*) from public.routine_exercises where routine_id = rc)) from public.routines where id = rc),
    'B (copia)|t|3|0');
  c := pg_temp.scalar_as(a, format($q$select id from public.duplicate_routine(%L, 'A (copy)')$q$, r1))::uuid;
  perform pg_temp.assert_eq('copy equals original, every column',
    (select string_agg(format('%s/%s/%s', re.gymbro_exercise_id, re.position, re.notes) || coalesce('['||(select string_agg(format('%s/%s/%s/%s/%s', s.position, s.min_reps, s.max_reps, s.rir, s.weight), ';' order by s.position) from public.routine_exercise_sets s where s.routine_exercise_id = re.id)||']',''), ',' order by re.position) from public.routine_exercises re where re.routine_id = c),
    (select string_agg(format('%s/%s/%s', re.gymbro_exercise_id, re.position, re.notes) || coalesce('['||(select string_agg(format('%s/%s/%s/%s/%s', s.position, s.min_reps, s.max_reps, s.rir, s.weight), ';' order by s.position) from public.routine_exercise_sets s where s.routine_exercise_id = re.id)||']',''), ',' order by re.position) from public.routine_exercises re where re.routine_id = r1));
  perform pg_temp.assert_eq('order', (select string_agg(name||':'||position, ',' order by position) from public.routines where split_id = s1), 'A:1,A (copy):2,B:3,B (copia):4,C:5');
  update public.routines set source_routine_id = r1 where id = r3;
  e := pg_temp.scalar_as(a, format($q$select id from public.duplicate_routine(%L)$q$, r3))::uuid;
  perform pg_temp.assert_eq('copy of a copy has no source', (select (source_routine_id is null)::text from public.routines where id = e), 'true');
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$, r3, g[3]));
  perform pg_temp.assert_eq('no update offered', pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, e)), '0');
  rb := pg_temp.scalar_as(b, $q$select id from public.create_routine('Secret', '#000000', null)$q$)::uuid;
  select split_id into sb from public.routines where id = rb;
  update public.splits set privacy = 'public' where id = sb;
  update public.custom_users set profile_privacy = 'public' where id = b;
  select md5(string_agg(format('%s:%s:%s:%s:%s', id, split_id, name, position, archived_at), ',' order by id)) into v_hash from public.routines;
  perform pg_temp.expect_error(a, format($q$select id from public.duplicate_routine(%L)$q$, rb), '^routine not found or not owned$');
  update public.splits set archived_at = now() where id = s1;
  perform pg_temp.expect_error(a, format($q$select id from public.duplicate_routine(%L)$q$, r1), '^routine not found or not owned$');
  update public.splits set archived_at = null where id = s1;
  perform pg_temp.expect_error(null, format($q$select id from public.duplicate_routine(%L)$q$, r1), 'permission denied');
  perform pg_temp.assert_eq('refusals changed nothing',
    (select md5(string_agg(format('%s:%s:%s:%s:%s', id, split_id, name, position, archived_at), ',' order by id)) from public.routines), v_hash);
  perform pg_temp.assert_eq('positions contiguous', (select (max(position) = count(*) and min(position) = 1)::text from public.routines where split_id = s1), 'true');
  perform pg_temp.assert_eq('long name kept', pg_temp.scalar_as(a, format($q$select length(name) from public.duplicate_routine(%L, %L)$q$, r2, repeat('x', 5000))), '5000');
  perform pg_temp.assert_eq('empty name fallback', pg_temp.scalar_as(a, format($q$select name from public.duplicate_routine(%L, '')$q$, r2)), 'B (copia)');
  perform pg_temp.assert_eq('stranger cannot read the copy', pg_temp.scalar_as(b, format($q$select count(*) from public.routines where id = %L$q$, c)), '0');
  raise exception 'ROLLBACK_TEST: duplicate_routine_edges passed';
end $$;
