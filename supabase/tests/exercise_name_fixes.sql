-- The name fixes (20261221120000_exercise_name_fixes.sql): 21 exercise names
-- of the catalog, keyed by exercise_id, so that no two exercises share a name.
-- Of the 21 exercises only 0739 (sled 45° leg press, broken "45в°") is in the
-- local seed (supabase/seed.sql); the other 20 are checked against the full
-- catalog when the migration is reviewed (the migration skips the missing ones).
-- Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  v_role uuid;
begin
  perform pg_temp.make_user(a);

  -- Of the 21 only 0739 is in the local seed: the migration skipped the rest.
  perform pg_temp.assert_eq('only 0739 of the 21 is local',
    (select string_agg(exercise_id, ',' order by exercise_id) from public.gymbro_exercises
      where exercise_id in ('0738', '0739', '1464', '0740', '0576', '1628', '1766', '0656',
                            '1371', '1394', '0570', '0108', '0161', '0378', '2705', '0039',
                            '1545', '0434', '0327', '1362', '0260')),
    '0739');

  foreach v_role in array array[null, a]::uuid[] loop
    -- The broken degree sign is fixed in English; the Spanish name was right.
    perform pg_temp.assert_eq('0739 has its fixed names',
      pg_temp.scalar_as(v_role, $q$select en.name_en || '|' || en.name_es
        from public.gymbro_exercises ge join public.exercise_names en on en.id = ge.exercise_name_id
       where ge.exercise_id = '0739'$q$),
      'sled 45° leg press|press de pierna en trineo 45°');
    -- The catalog search finds it by the fixed name, in both languages.
    perform pg_temp.assert_eq('search finds the fixed English name',
      pg_temp.scalar_as(v_role, $q$select string_agg(name, ',' order by name)
        from public.get_exercises('en', null, null, null, null, 100, 0, 'sled 45° leg')$q$),
      'sled 45° leg press');
    perform pg_temp.assert_eq('search in Spanish still finds it',
      pg_temp.scalar_as(v_role, $q$select string_agg(name, ',' order by name)
        from public.get_exercises('es', null, null, null, null, 100, 0, 'sled 45° leg')$q$),
      'press de pierna en trineo 45°');
  end loop;

  -- No broken degree sign is left in the catalog.
  perform pg_temp.assert_eq('no broken degree sign',
    (select count(*)::text from public.exercise_names
      where name_en like '%в°%' or name_es like '%в°%'),
    '0');

  -- 0739 keeps a names row of its own.
  perform pg_temp.assert_eq('0739 names row is not shared',
    (select count(*)::text from public.gymbro_exercises ge
      where ge.exercise_name_id = (select exercise_name_id from public.gymbro_exercises where exercise_id = '0739')),
    '1');

  -- No two exercises share a name, in either language.
  perform pg_temp.assert_eq('no two exercises share name_en',
    (select count(*)::text from (
       select en.name_en from public.gymbro_exercises ge
         join public.exercise_names en on en.id = ge.exercise_name_id
        group by en.name_en having count(*) > 1) d),
    '0');
  perform pg_temp.assert_eq('no two exercises share name_es',
    (select count(*)::text from (
       select en.name_es from public.gymbro_exercises ge
         join public.exercise_names en on en.id = ge.exercise_name_id
        where en.name_es is not null
        group by en.name_es having count(*) > 1) d),
    '0');

  raise exception 'ROLLBACK_TEST: exercise_name_fixes ok';
end $$;
