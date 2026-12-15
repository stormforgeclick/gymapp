-- "No cuenta" and adductors (20261221100000_exercise_muscle_no_load.sql): a
-- correction with no target makes an exercise add nothing (the view returns a
-- null target and no secondaries, never the catalog's), such a correction can't
-- get secondaries, muscle_groups has "adductors" (usable as a correction
-- secondary), and the exercise filter only offers muscle groups that have
-- exercises. Clients still write none of it. Builds its own correction rows on
-- exercises of the local seed (supabase/seed.sql). Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  v_sql text;
  v_role uuid;
begin
  perform pg_temp.make_user(a);

  -- Incline bench press (0047) has no correction: the catalog says pectorals ·
  -- shoulders, triceps. Mark it as "doesn't count" (no target, no secondaries).
  insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
  select ge.id, null, 'no_load' from public.gymbro_exercises ge where ge.exercise_id = '0047';

  -- The 45° sled leg press (0739) is corrected (quads · glutes 0.5, hamstrings
  -- 0.25): adductors join it as a minor secondary.
  insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
  select ge.id, mg.id, 0.25
    from public.gymbro_exercises ge, public.muscle_groups mg
   where ge.exercise_id = '0739' and mg.name_en = 'adductors';

  -- "target|corrected|muscle:weight,..." of one exercise, read through the view.
  v_sql := $q$select coalesce(target, 'null') || '|' || corrected || '|' ||
      coalesce((select string_agg((e->>'muscle') || ':' || (e->>'weight'), ',' order by ord)
                  from jsonb_array_elements(secondary) with ordinality as x(e, ord)), '')
    from public.exercise_muscles where exercise_id = %L$q$;

  foreach v_role in array array[null, a]::uuid[] loop
    perform pg_temp.assert_eq('a no-target correction returns no target and no secondaries, not the catalog''s',
      pg_temp.scalar_as(v_role, format(v_sql, '0047')), 'null|true|');
    perform pg_temp.assert_eq('its secondary is an empty array',
      pg_temp.scalar_as(v_role, $q$select secondary::text from public.exercise_muscles where exercise_id = '0047'$q$), '[]');
    perform pg_temp.assert_eq('adductors can be a correction secondary',
      pg_temp.scalar_as(v_role, format(v_sql, '0739')), 'quads|true|glutes:0.5,adductors:0.25,hamstrings:0.25');
    -- Not corrected: still the catalog muscles.
    perform pg_temp.assert_eq('an exercise without a correction keeps the catalog muscles',
      pg_temp.scalar_as(v_role, format(v_sql, '1615')), 'biceps|false|forearms:0.5');

    -- The adductors muscle group exists once, in English and Spanish.
    perform pg_temp.assert_eq('muscle group adductors',
      pg_temp.scalar_as(v_role, $q$select string_agg(name_en || '/' || name_es, ',') from public.muscle_groups where name_en = 'adductors'$q$),
      'adductors/aductores');

    -- The filter offers exactly the muscle groups some exercise has.
    perform pg_temp.assert_eq('the filter offers only muscle groups with exercises',
      pg_temp.scalar_as(v_role, $q$select string_agg(g->>'name', ',' order by g->>'name')
        from json_array_elements(public.get_exercise_filters('en')->'muscle_groups') g$q$),
      (select string_agg(mg.name_en, ',' order by mg.name_en) from public.muscle_groups mg
        where exists (select 1 from public.gymbro_exercises ge where ge.muscle_group_id = mg.id)));
    perform pg_temp.assert_eq('the filter does not offer adductors (no exercise has them)',
      pg_temp.scalar_as(v_role, $q$select count(*)::text
        from json_array_elements(public.get_exercise_filters('es')->'muscle_groups') g where g->>'name' = 'aductores'$q$),
      '0');
    perform pg_temp.assert_eq('the filter still offers a group with exercises, in Spanish',
      pg_temp.scalar_as(v_role, $q$select count(*)::text
        from json_array_elements(public.get_exercise_filters('es')->'muscle_groups') g where g->>'name' = 'bíceps'$q$),
      '1');
  end loop;

  -- A no-target correction can't get a secondary (checked as the owner)...
  begin
    insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
    select ge.id, mg.id, 0.5 from public.gymbro_exercises ge, public.muscle_groups mg
     where ge.exercise_id = '0047' and mg.name_en = 'shoulders';
    raise exception 'ASSERT FAILED: a no-target correction got a secondary';
  exception when check_violation then
    if sqlerrm not like '%has no target, so it has no secondaries%' then raise; end if;
  end;
  -- ...not by moving one from another exercise...
  begin
    update public.exercise_muscle_correction_secondaries
       set gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '0047')
     where gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '0739');
    raise exception 'ASSERT FAILED: a secondary moved to a no-target correction';
  exception when check_violation then
    if sqlerrm not like '%has no target, so it has no secondaries%' then raise; end if;
  end;
  -- ...and a correction with secondaries can't lose its target.
  begin
    update public.exercise_muscle_corrections set target_id = null
     where gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '0739');
    raise exception 'ASSERT FAILED: a correction with secondaries lost its target';
  exception when check_violation then
    if sqlerrm not like '%has secondaries, so it needs a target%' then raise; end if;
  end;
  perform pg_temp.assert_eq('the no-target correction still has no secondaries',
    (select count(*)::text from public.exercise_muscle_correction_secondaries s
       join public.gymbro_exercises ge on ge.id = s.gymbro_exercise_id where ge.exercise_id = '0047'),
    '0');

  -- Without its secondaries, a correction can drop its target.
  delete from public.exercise_muscle_correction_secondaries
   where gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '1742');
  update public.exercise_muscle_corrections set target_id = null
   where gymbro_exercise_id = (select id from public.gymbro_exercises where exercise_id = '1742');
  perform pg_temp.assert_eq('a correction without secondaries can become no-target',
    pg_temp.scalar_as(a, format(v_sql, '1742')), 'null|true|');

  -- No client writes the corrections nor the muscle groups (anon nor signed in).
  foreach v_role in array array[null, a]::uuid[] loop
    perform pg_temp.expect_error(v_role,
      $q$insert into public.exercise_muscle_corrections (gymbro_exercise_id, target_id, family)
         select ge.id, null, 'x' from public.gymbro_exercises ge where exercise_id = '1615' returning 1$q$,
      'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$update public.exercise_muscle_corrections set target_id = null returning 1$q$, 'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$insert into public.exercise_muscle_correction_secondaries (gymbro_exercise_id, muscle_group_id, weight)
         select c.gymbro_exercise_id, mg.id, 0.25 from public.exercise_muscle_corrections c, public.muscle_groups mg
          where mg.name_en = 'adductors' limit 1 returning 1$q$,
      'permission denied');
    perform pg_temp.expect_error(v_role,
      $q$insert into public.muscle_groups (name_en, name_es) values ('x', 'x') returning 1$q$,
      'permission denied|row-level security');
    -- RLS has no delete policy for muscle_groups: a delete reaches no row.
    perform pg_temp.assert_eq('a client deletes no muscle group',
      pg_temp.scalar_as(v_role, $q$with d as (delete from public.muscle_groups where name_en = 'adductors' returning 1)
        select count(*)::text from d$q$),
      '0');
  end loop;

  perform pg_temp.assert_eq('adductors is still there',
    (select count(*)::text from public.muscle_groups where name_en = 'adductors'), '1');

  raise exception 'ROLLBACK_TEST: exercise_muscle_no_load ok';
end $$;
