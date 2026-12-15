-- The muscle audit data (20261221110000_exercise_muscle_audit_data.sql): 880
-- corrections from a review of the whole catalog, keyed by exercise_id. Each
-- listed exercise gets the audit's target (null = "no cuenta"), family and
-- exactly its secondaries; corrected exercises not in the audit keep theirs.
-- Uses the exercises of the local seed (supabase/seed.sql). Needs _helpers.sql.
do $$
declare
  a uuid := gen_random_uuid();
  v_sql text;
  v_role uuid;
begin
  perform pg_temp.make_user(a);

  -- "target|corrected|muscle:weight,..." of one exercise, read through the view.
  v_sql := $q$select coalesce(target, 'null') || '|' || corrected || '|' ||
      coalesce((select string_agg((e->>'muscle') || ':' || (e->>'weight'), ',' order by ord)
                  from jsonb_array_elements(secondary) with ordinality as x(e, ord)), '')
    from public.exercise_muscles where exercise_id = %L$q$;

  foreach v_role in array array[null, a]::uuid[] loop
    -- Stretches don't count (the catalog said calves · hamstrings; pectorals · deltoids, triceps).
    perform pg_temp.assert_eq('a stretch does not count',
      pg_temp.scalar_as(v_role, format(v_sql, '1708')), 'null|true|');
    perform pg_temp.assert_eq('a mobility drill does not count',
      pg_temp.scalar_as(v_role, format(v_sql, '2203')), 'null|true|');
    -- Cardio keeps its target and loses its secondaries (the catalog listed four legs muscles).
    perform pg_temp.assert_eq('cardio has no secondaries',
      pg_temp.scalar_as(v_role, format(v_sql, '3361')), 'cardiovascular system|true|');
    -- A squat: the catalog said glutes · calves, hamstrings, quadriceps.
    perform pg_temp.assert_eq('one leg squat is quads · glutes 0.5, hamstrings 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '1476')), 'quads|true|glutes:0.5,hamstrings:0.25');
    -- Adductors as a secondary.
    perform pg_temp.assert_eq('lateral lunge is glutes · adductors 0.5, quadriceps 0.5, hamstrings 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '1410')), 'glutes|true|adductors:0.5,quadriceps:0.5,hamstrings:0.25');
    -- Previously corrected (back_pull: biceps 0.5, forearms 0.25) and changed: rear delts join.
    perform pg_temp.assert_eq('inverted row gains shoulders 0.25',
      pg_temp.scalar_as(v_role, format(v_sql, '0499')), 'upper back|true|biceps:0.5,forearms:0.25,shoulders:0.25');
    perform pg_temp.assert_eq('inverted row family',
      pg_temp.scalar_as(v_role, $q$select c.family from public.exercise_muscle_corrections c
        join public.gymbro_exercises ge on ge.id = c.gymbro_exercise_id where ge.exercise_id = '0499'$q$),
      'audit_remos');
    -- Corrected before and not in the audit: unchanged, family included.
    perform pg_temp.assert_eq('leg press keeps its previous correction',
      pg_temp.scalar_as(v_role, format(v_sql, '0739')), 'quads|true|glutes:0.5,hamstrings:0.25');
    perform pg_temp.assert_eq('triceps kickback keeps its previous correction',
      pg_temp.scalar_as(v_role, format(v_sql, '1742')), 'triceps|true|');
    perform pg_temp.assert_eq('untouched corrections keep their family',
      pg_temp.scalar_as(v_role, $q$select string_agg(ge.exercise_id || ':' || c.family, ',' order by ge.exercise_id)
        from public.exercise_muscle_corrections c join public.gymbro_exercises ge on ge.id = c.gymbro_exercise_id
       where ge.exercise_id in ('0739', '1742')$q$),
      '0739:leg_press,1742:triceps_isolation');
    -- Never corrected and not in the audit: still the catalog muscles.
    perform pg_temp.assert_eq('incline bench press keeps the catalog muscles',
      pg_temp.scalar_as(v_role, format(v_sql, '0047')), 'pectorals|false|shoulders:0.5,triceps:0.5');

    -- The corrections of the local seed: the 11 earlier ones ∪ the 25 local
    -- exercises of the audit (4 in both).
    perform pg_temp.assert_eq('corrected exercises of the local seed',
      pg_temp.scalar_as(v_role, $q$select count(*) || ':' || string_agg(ge.exercise_id, ',' order by ge.exercise_id)
        from public.exercise_muscle_corrections c join public.gymbro_exercises ge on ge.id = c.gymbro_exercise_id$q$),
      '32:0223,0286,0318,0322,0329,0337,0454,0499,0524,0535,0739,0768,0805,0841,0970,0992,1320,1344,1410,1476,1683,1708,1742,2203,3016,3162,3202,3203,3301,3361,3523,3664');
  end loop;

  -- No correction without a target has a secondary row.
  perform pg_temp.assert_eq('no-target corrections have no secondaries',
    (select count(*)::text from public.exercise_muscle_correction_secondaries s
       join public.exercise_muscle_corrections c on c.gymbro_exercise_id = s.gymbro_exercise_id
      where c.target_id is null),
    '0');

  raise exception 'ROLLBACK_TEST: exercise_muscle_audit_data ok';
end $$;
