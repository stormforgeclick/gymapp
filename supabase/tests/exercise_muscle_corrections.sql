-- Muscle corrections for muscle load (20261220100000_exercise_muscle_corrections.sql):
-- exercise_muscle_corrections (+ exercise_muscle_correction_secondaries) fix the
-- catalog's muscles of some exercises, and the view exercise_muscles returns, for
-- every catalog exercise, its primary muscle and its secondary ones with a weight
-- (catalog secondaries 0.5, corrected ones as stored). Everyone reads; no client
-- writes. Uses the exercises of the local seed (supabase/seed.sql), with the
-- data of the later migrations (the audit, 20261221110000). Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  v_sql text;
  v_role uuid;
begin
  perform pg_temp.make_user(a);

  -- "target|corrected|muscle:weight,..." of one exercise, read through the view.
  v_sql := $q$select target || '|' || corrected || '|' ||
      coalesce((select string_agg((e->>'muscle') || ':' || (e->>'weight'), ',' order by ord)
                  from jsonb_array_elements(secondary) with ordinality as x(e, ord)), '')
    from public.exercise_muscles where exercise_id = %L$q$;

  foreach v_role in array array[null, a]::uuid[] loop
    -- The 45° sled leg press: the catalog says glutes · quadriceps, hamstrings, calves.
    perform pg_temp.assert_eq('leg press is corrected to quads · glutes 0.5, hamstrings 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '0739')), 'quads|true|glutes:0.5,hamstrings:0.25');
    -- A row keeps its catalog primary (upper back); the forearms only grip.
    -- Since the audit (20261221110000) the rear delts join at 0.25.
    perform pg_temp.assert_eq('inverted row is corrected to biceps 0.5, forearms 0.25, shoulders 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '0499')), 'upper back|true|biceps:0.5,forearms:0.25,shoulders:0.25');
    perform pg_temp.assert_eq('incline curl is corrected to forearms 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '0318')), 'biceps|true|forearms:0.25');
    -- Corrected with no secondaries at all.
    perform pg_temp.assert_eq('triceps kickback is corrected to triceps alone',
      pg_temp.scalar_as(v_role, format(v_sql, '1742')), 'triceps|true|');
    -- Not corrected: the catalog muscles, every secondary at 0.5.
    perform pg_temp.assert_eq('incline bench press keeps the catalog muscles at 0.5',
      pg_temp.scalar_as(v_role, format(v_sql, '0047')), 'pectorals|false|shoulders:0.5,triceps:0.5');
    perform pg_temp.assert_eq('hammer preacher curl keeps the catalog muscles at 0.5',
      pg_temp.scalar_as(v_role, format(v_sql, '1615')), 'biceps|false|forearms:0.5');
    -- Corrected by the audit (20261221110000).
    perform pg_temp.assert_eq('lateral lunge is corrected to adductors 0.5, quadriceps 0.5, hamstrings 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '1410')), 'glutes|true|adductors:0.5,quadriceps:0.5,hamstrings:0.25');

    -- Every catalog exercise is in the view, once.
    perform pg_temp.assert_eq('the view has every catalog exercise once',
      pg_temp.scalar_as(v_role, 'select count(*) || ''/'' || count(distinct gymbro_exercise_id) from public.exercise_muscles'),
      (select count(*) || '/' || count(*) from public.gymbro_exercises));
    -- The view's id is the catalog's id (what the app asks by).
    perform pg_temp.assert_eq('the view is keyed by gymbro_exercises.id',
      pg_temp.scalar_as(v_role, format('select gymbro_exercise_id::text from public.exercise_muscles where exercise_id = %L', '0739')),
      (select id::text from public.gymbro_exercises where exercise_id = '0739'));

    -- The corrected exercises of the local seed, read straight from the table
    -- (after the audit, 20261221110000: see exercise_muscle_audit_data).
    perform pg_temp.assert_eq('corrected exercises of the local seed',
      pg_temp.scalar_as(v_role, $q$select string_agg(ge.exercise_id, ',' order by ge.exercise_id)
        from public.exercise_muscle_corrections c join public.gymbro_exercises ge on ge.id = c.gymbro_exercise_id$q$),
      '0223,0286,0318,0322,0329,0337,0454,0499,0524,0535,0739,0768,0805,0841,0970,0992,1320,1344,1410,1476,1683,1708,1742,2203,3016,3162,3202,3203,3301,3361,3523,3664');
  end loop;

  -- No client writes the corrections (anon nor signed in), nor the view.
  foreach v_role in array array[null, a]::uuid[] loop
    perform pg_temp.expect_error(v_role,
      $q$insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
         select ge.id, ge.target_id, 'x' from public.gymbro_exercises ge where exercise_id = '0047' returning 1$q$,
      'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$update public.exercise_muscle_corrections set family = 'x' returning 1$q$, 'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$delete from public.exercise_muscle_corrections returning 1$q$, 'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
         select c.gymbro_exercise_id, mg.id, 0.5 from public.exercise_muscle_corrections c, public.muscle_groups mg
          where mg.name_en = 'calves' limit 1 returning 1$q$,
      'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$update public.exercise_muscle_correction_secondaries set weight = 0.5 returning 1$q$, 'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$delete from public.exercise_muscle_correction_secondaries returning 1$q$, 'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$update public.exercise_muscles set corrected = false returning 1$q$,
      'permission denied|cannot update view');
    perform pg_temp.expect_error(v_role,
      $q$delete from public.exercise_muscles returning 1$q$, 'permission denied|cannot delete from view');
  end loop;

  -- A secondary weighs 0.25 or 0.5, nothing else (checked as the owner).
  begin
    update public.exercise_muscle_correction_secondaries set weight = 0.75;
    raise exception 'ASSERT FAILED: weight 0.75 was accepted';
  exception when check_violation then null;
  end;

  -- RLS is on in both tables.
  perform pg_temp.assert_eq('RLS on the corrections tables',
    (select string_agg(relname || ':' || relrowsecurity, ',' order by relname) from pg_class
      where oid in ('public.exercise_muscle_corrections'::regclass, 'public.exercise_muscle_correction_secondaries'::regclass)),
    'exercise_muscle_correction_secondaries:true,exercise_muscle_corrections:true');

  raise exception 'ROLLBACK_TEST: exercise_muscle_corrections ok';
end $$;
