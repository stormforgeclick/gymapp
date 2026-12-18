-- "Duplicar rutina": duplicate_routine(routine, name) makes an independent copy
-- of the owner's routine in the same split, right after it (the later routines,
-- archived ones too, move one place down), with all its exercises, their order
-- and notes, and every set with its reps, RIR and weight. The copy has no
-- source (source_routine_id null), so get_routine_copy_update never offers to
-- update it. Its name is the one the app sends (built from its language), or
-- "{name} (copia)" without one. Refused, changing nothing, for someone else's
-- routine, for anon, for an archived routine and for one that does not exist.
-- Needs _helpers.sql.
--   owner = a, stranger = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  g uuid[];
  v_split uuid;
  v_push uuid;
  v_pull uuid;
  v_legs uuid;
  v_e1 uuid;
  v_e2 uuid;
  v_dup uuid;
  v_dup2 uuid;
  v_row text;
  v_src_changed timestamptz;
  v_state text;
begin
  select array_agg(id order by id) into g
    from (select id from public.gymbro_exercises order by id limit 2) e;

  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  -- Push (g1 with notes and two sets with RIR and weight, g2 with one set),
  -- Pull, and Legs, archived.
  v_push := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_push;
  v_pull := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Pull', '#445566', %L)$q$, v_split))::uuid;
  v_legs := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Legs', '#778899', %L)$q$, v_split))::uuid;
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, v_legs));
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L, %L]::uuid[])$q$,
    v_push, g[1], g[2]));
  select id into v_e1 from public.routine_exercises where routine_id = v_push and gymbro_exercise_id = g[1];
  select id into v_e2 from public.routine_exercises where routine_id = v_push and gymbro_exercise_id = g[2];
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 6, "max_reps": 8, "weight": 80.5}, {"min_reps": 8, "max_reps": 10, "weight": 70}]'::jsonb)$q$, v_e1));
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 12, "max_reps": 15}]'::jsonb)$q$, v_e2));
  update public.routine_exercises set notes = 'codos cerrados' where id = v_e1;
  update public.routine_exercise_sets set rir = 2 where routine_exercise_id = v_e1 and position = 1;
  update public.routine_exercise_sets set rir = 1.5 where routine_exercise_id = v_e1 and position = 2;
  -- Its content changed some time ago, so a touch would show.
  update public.routines set content_changed_at = now() - interval '1 hour' where id = v_push;
  select content_changed_at into v_src_changed from public.routines where id = v_push;

  -- Duplicated without a name: "Push (copia)", right after Push.
  v_row := pg_temp.scalar_as(a, format(
    $q$select concat_ws('|', name, color, split_id) from public.duplicate_routine(%L)$q$, v_push));
  select id into v_dup from public.routines where split_id = v_split and name = 'Push (copia)';
  perform pg_temp.assert_eq('it returns the new routine with its name, color and split',
    v_row, format('Push (copia)|#112233|%s', v_split));
  perform pg_temp.assert_eq('the copy lands right after the original; the later ones, archived too, move down',
    (select string_agg(format('%s:%s', name, position), ',' order by position)
       from public.routines where split_id = v_split),
    'Push:1,Push (copia):2,Pull:3,Legs:4');
  perform pg_temp.assert_eq('the copy is not archived and has no source',
    (select format('%s|%s|%s', archived_at is null, source_routine_id is null, source_synced_at is null)
       from public.routines where id = v_dup), 't|t|t');
  perform pg_temp.assert_eq('the copy''s content time is set',
    (select (content_changed_at is not null and content_changed_at <= now())::text
       from public.routines where id = v_dup), 'true');
  perform pg_temp.assert_eq('the copy has everything: exercises, order, notes, sets, reps, RIR and weight',
    (select string_agg(format('%s/%s/%s/%s/%s-%s/%s/%s', re.gymbro_exercise_id, re.position, re.notes,
                              s.position, s.min_reps, s.max_reps, s.rir, s.weight),
                       ',' order by re.position, s.position)
       from public.routine_exercises re join public.routine_exercise_sets s on s.routine_exercise_id = re.id
      where re.routine_id = v_dup),
    format('%s/1/codos cerrados/1/6-8/2.0/80.50,%s/1/codos cerrados/2/8-10/1.5/70.00,%s/2//1/12-15//',
           g[1], g[1], g[2]));
  perform pg_temp.assert_eq('the copy has its own rows, not the original''s',
    (select count(*)::text from public.routine_exercises where routine_id = v_dup and id in (v_e1, v_e2)), '0');
  perform pg_temp.assert_eq('the original keeps its exercises and sets',
    (select format('%s|%s', count(distinct re.id), count(s.id))
       from public.routine_exercises re join public.routine_exercise_sets s on s.routine_exercise_id = re.id
      where re.routine_id = v_push), '2|3');
  perform pg_temp.assert_eq('the original''s content did not change',
    (select (content_changed_at = v_src_changed)::text from public.routines where id = v_push), 'true');
  perform pg_temp.assert_eq('the copy offers no update',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_dup)), '0');

  -- With the name the app sends (trimmed), the original being the last active one.
  v_dup2 := pg_temp.scalar_as(a, format(
    $q$select id from public.duplicate_routine(%L, '  Pull (copy) ')$q$, v_pull))::uuid;
  perform pg_temp.assert_eq('the name sent is used, trimmed',
    (select name from public.routines where id = v_dup2), 'Pull (copy)');
  perform pg_temp.assert_eq('a copy of the last one goes before the archived one',
    (select string_agg(format('%s:%s', name, position), ',' order by position)
       from public.routines where split_id = v_split),
    'Push:1,Push (copia):2,Pull:3,Pull (copy):4,Legs:5');
  perform pg_temp.assert_eq('a blank name falls back to "(copia)"',
    pg_temp.scalar_as(a, format($q$select name from public.duplicate_routine(%L, '   ')$q$, v_dup2)),
    'Pull (copy) (copia)');

  -- Refusals change nothing.
  select format('%s#%s#%s',
           (select string_agg(format('%s:%s:%s:%s', id, name, position, archived_at is null), ',' order by id)
              from public.routines where split_id = v_split),
           (select count(*) from public.routine_exercises re join public.routines r on r.id = re.routine_id
             where r.split_id = v_split),
           (select count(*) from public.routine_exercise_sets s join public.routine_exercises re on re.id = s.routine_exercise_id
              join public.routines r on r.id = re.routine_id where r.split_id = v_split))
    into v_state;

  perform pg_temp.expect_error(b, format($q$select id from public.duplicate_routine(%L)$q$, v_push),
    'routine not found or not owned');
  perform pg_temp.expect_error(null, format($q$select id from public.duplicate_routine(%L)$q$, v_push),
    'permission denied');
  perform pg_temp.expect_error(a, format($q$select id from public.duplicate_routine(%L)$q$, v_legs),
    'routine not found or not owned');
  perform pg_temp.expect_error(a, format($q$select id from public.duplicate_routine(%L)$q$, gen_random_uuid()),
    'routine not found or not owned');
  perform pg_temp.expect_error(a, $q$select id from public.duplicate_routine(null)$q$,
    'routine not found or not owned');

  perform pg_temp.assert_eq('the refusals changed nothing',
    format('%s#%s#%s',
      (select string_agg(format('%s:%s:%s:%s', id, name, position, archived_at is null), ',' order by id)
         from public.routines where split_id = v_split),
      (select count(*) from public.routine_exercises re join public.routines r on r.id = re.routine_id
        where r.split_id = v_split),
      (select count(*) from public.routine_exercise_sets s join public.routine_exercises re on re.id = s.routine_exercise_id
         join public.routines r on r.id = re.routine_id where r.split_id = v_split)),
    v_state);
  perform pg_temp.assert_eq('the stranger got no routine',
    (select count(*)::text from public.routines r join public.splits s on s.id = r.split_id where s.user_id = b), '0');

  raise exception 'ROLLBACK_TEST: duplicate_routine passed';
end $$;
