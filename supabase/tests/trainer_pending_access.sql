-- A trainer assignment opens the trainer's split to the gymbro only once the
-- gymbro accepts it: while it is pending they cannot see the split, its
-- routines or its exercises (in the shared preview), nor import them. The
-- exercise and set rows themselves are never read directly by the gymbro, not
-- even once accepted: only their owner reads those (shared_notes_direct_read).
-- Needs _helpers.sql.
--   trainer = a (private profile, private split), gymbro = d
do $$
declare
  a uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  v_routine uuid;
  v_split uuid;
  v_exercise uuid;
  v_target_split uuid;
  v_assignment uuid;
  v_copy uuid;
  v_status text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(d);
  update public.custom_users set profile_privacy = 'private' where id = a;

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Plan', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  select id into v_exercise from public.gymbro_exercises order by id limit 1;
  perform pg_temp.scalar_as(a,
    format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$, v_routine, v_exercise));
  insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, weight)
  select id, 100, 8, 12, 50 from public.routine_exercises where routine_id = v_routine;
  v_target_split := pg_temp.scalar_as(d, $q$select public.ensure_default_split()$q$)::uuid;

  insert into public.trainer_assignments (trainer_id, gymbro_id, split_id, status)
  values (a, d, v_split, 'pending') returning id into v_assignment;

  foreach v_status in array array['pending', 'accepted'] loop
    update public.trainer_assignments set status = v_status::public.assignment_status where id = v_assignment;

    perform pg_temp.assert_eq(format('%s: split rows seen by the gymbro', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.splits where id = %L$q$, v_split)),
      case v_status when 'pending' then '0' else '1' end);
    perform pg_temp.assert_eq(format('%s: routine rows seen by the gymbro', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.routines where id = %L$q$, v_routine)),
      case v_status when 'pending' then '0' else '1' end);
    perform pg_temp.assert_eq(format('%s: exercise rows seen by the gymbro', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.routine_exercises where routine_id = %L$q$, v_routine)),
      '0');
    perform pg_temp.assert_eq(format('%s: set rows seen by the gymbro', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.routine_exercise_sets s
        join public.routine_exercises re on re.id = s.routine_exercise_id
         where re.routine_id = %L and s.position = 100$q$, v_routine)),
      '0');
    perform pg_temp.assert_eq(format('%s: shared routine preview', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.get_shared_routine(%L)$q$, v_routine)),
      case v_status when 'pending' then '0' else '1' end);
    perform pg_temp.assert_eq(format('%s: shared routine exercises', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.get_shared_routine_exercises(%L, 'en')$q$, v_routine)),
      case v_status when 'pending' then '0' else '1' end);
    perform pg_temp.assert_eq(format('%s: sets in the shared preview', v_status),
      pg_temp.scalar_as(d, format($q$select count(*) from public.get_shared_routine_exercises(%L, 'en') e,
        jsonb_array_elements(e.sets) s where (s->>'position')::int = 100$q$, v_routine)),
      case v_status when 'pending' then '0' else '1' end);

    if v_status = 'pending' then
      perform pg_temp.expect_error(d, format($q$select public.import_routine(%L, %L)$q$, v_routine, v_target_split),
        'Source routine not found or unavailable');
      perform pg_temp.expect_error(d, format($q$select public.import_split(%L)$q$, v_split), 'cannot import');
      perform pg_temp.assert_eq('pending: nothing was copied',
        (select count(*)::text from public.routines r join public.splits s on s.id = r.split_id
          where s.user_id = d and r.source_routine_id = v_routine), '0');
    else
      v_copy := pg_temp.scalar_as(d, format($q$select public.import_routine(%L, %L)$q$, v_routine, v_target_split))::uuid;
      perform pg_temp.assert_eq('accepted: the routine is imported into the gymbro split',
        (select count(*)::text from public.routines where id = v_copy and split_id = v_target_split), '1');
      v_copy := pg_temp.scalar_as(d, format($q$select public.import_split(%L, 'From trainer')$q$, v_split))::uuid;
      perform pg_temp.assert_eq('accepted: the split is imported for the gymbro',
        (select count(*)::text from public.splits where id = v_copy and user_id = d), '1');
    end if;
  end loop;

  raise exception 'ROLLBACK_TEST: trainer_pending_access ok';
end $$;
