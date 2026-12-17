-- "Actualizar mi copia": a routine keeps when its content (exercises, their
-- order, their sets) last changed (routines.content_changed_at, kept by the
-- database) and a copy keeps the source time it was last synced to
-- (routines.source_synced_at, set when it is copied and when it is updated).
-- get_routine_copy_update(routine) says whether the owner's copy has an update
-- (the source still exists, is still visible to them and changed after the
-- synced time) and from whom; update_routine_copy(routine, expected time) makes
-- the copy's exercises and sets exactly the source's, in place, so workout
-- history keeps its links; refused (PT409) if the source changed again since
-- the time the app saw. Needs _helpers.sql.
--   author = a, copier (gymbro) = b, stranger = d
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  v_handle text := 'src_' || substr(md5(a::text), 1, 8);
  g uuid[];
  v_src uuid;
  v_src_split uuid;
  v_b_split uuid;
  v_copy uuid;
  v_ids uuid[];
  v_e1 uuid;
  v_e2 uuid;
  v_e3 uuid;
  v_copy_e1 uuid;
  v_copy_e2 uuid;
  v_copy_e4 uuid;
  v_workout uuid;
  v_seen timestamptz;
  v_before text;
  v_own uuid;
  v_own_copy uuid;
  v_split_copy uuid;
  v_dup uuid;
  v_dup_copy uuid;
  v_x uuid;
  v_y uuid;
  v_finished uuid;
  v_finished_at timestamptz;
begin
  select array_agg(id order by id) into g
    from (select id from public.gymbro_exercises order by id limit 4) e;

  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(d);
  update public.custom_users set user_name = v_handle, profile_privacy = 'gymbros' where id = a;
  insert into public.friendships (requester_id, addressee_id, status) values (a, b, 'accepted');

  -- The author's routine: g1 (2 sets, notes, RIR), g2.
  v_src := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_src_split from public.routines where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'gymbros')$q$, v_src_split));
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L, %L]::uuid[])$q$,
    v_src, g[1], g[2]));
  select id into v_e1 from public.routine_exercises where routine_id = v_src and gymbro_exercise_id = g[1];
  select id into v_e2 from public.routine_exercises where routine_id = v_src and gymbro_exercise_id = g[2];
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 6, "max_reps": 8, "weight": 80}, {"min_reps": 8, "max_reps": 10, "weight": 70}]'::jsonb)$q$, v_e1));
  update public.routine_exercises set notes = 'codos cerrados' where id = v_e1;
  update public.routine_exercise_sets set rir = 2 where routine_exercise_id = v_e1;

  -- Copied: the copy is synced to the source's time and has no update.
  v_b_split := pg_temp.scalar_as(b, $q$select public.ensure_default_split()$q$)::uuid;
  v_copy := pg_temp.scalar_as(b, format($q$select public.import_routine(%L, %L)$q$, v_src, v_b_split))::uuid;
  perform pg_temp.assert_eq('a new copy is synced to its source''s time',
    (select (c.source_synced_at = s.content_changed_at)::text
       from public.routines c join public.routines s on s.id = c.source_routine_id where c.id = v_copy), 'true');
  perform pg_temp.assert_eq('a routine that is not a copy has no synced time',
    (select (source_synced_at is null)::text from public.routines where id = v_src), 'true');
  perform pg_temp.assert_eq('a new copy has no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');

  -- Every kind of content change moves the time; a rename does not.
  update public.routines set content_changed_at = content_changed_at - interval '1 hour' where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.update_routine(%L, 'Empuje', '#445566')$q$, v_src));
  perform pg_temp.assert_eq('renaming or recoloring is not a content change',
    (select (content_changed_at < now())::text from public.routines where id = v_src), 'true');
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 10, "max_reps": 12, "weight": 20}]'::jsonb)$q$, v_e2));
  perform pg_temp.assert_eq('changing the sets is a content change',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');
  update public.routines set content_changed_at = content_changed_at - interval '1 hour' where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select public.reorder_routine_exercises(%L, array[%L, %L]::uuid[])$q$,
    v_src, v_e2, v_e1));
  perform pg_temp.assert_eq('reordering is a content change',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');
  update public.routines set content_changed_at = content_changed_at - interval '1 hour' where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_src, g[3]));
  select id into v_e3 from public.routine_exercises where routine_id = v_src and gymbro_exercise_id = g[3];
  perform pg_temp.assert_eq('adding an exercise is a content change',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');
  update public.routines set content_changed_at = content_changed_at - interval '1 hour' where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine_exercise(%L)$q$, v_e2));
  perform pg_temp.assert_eq('removing an exercise is a content change',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');

  -- The copy was synced before all that (times kept apart: a test is one
  -- transaction, where now() never moves).
  update public.routines set source_synced_at = now() - interval '2 hours' where id = v_copy;
  -- The copier's own changes: renamed, notes, an exercise of their own (g4),
  -- and a workout that used the copy's g1 and g2.
  perform pg_temp.scalar_as(b, format($q$select count(*) from public.update_routine(%L, 'Mi push', '#abcdef')$q$, v_copy));
  perform pg_temp.scalar_as(b, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_copy, g[4]));
  select id into v_copy_e1 from public.routine_exercises where routine_id = v_copy and gymbro_exercise_id = g[1];
  select id into v_copy_e2 from public.routine_exercises where routine_id = v_copy and gymbro_exercise_id = g[2];
  select id into v_copy_e4 from public.routine_exercises where routine_id = v_copy and gymbro_exercise_id = g[4];
  update public.routine_exercises set notes = 'mis notas' where id = v_copy_e1;
  -- A finished workout, with a set done on each (a finished workout takes no
  -- new exercises: they go in while open, then it is finished)...
  insert into public.workouts (user_id, routine_id, started_at) values (b, v_copy, now() - interval '3 days')
  returning id into v_finished;
  insert into public.workout_exercises (workout_id, routine_exercise_id, gymbro_exercise_id, position)
  values (v_finished, v_copy_e1, g[1], 1), (v_finished, v_copy_e2, g[2], 2);
  insert into public.workout_sets (workout_exercise_id, position, reps, weight, completed)
  select id, 1, 8, 60, true from public.workout_exercises where workout_id = v_finished;
  v_finished_at := now() - interval '3 days' + interval '1 hour';
  update public.workouts set finished_at = v_finished_at where id = v_finished;
  -- ...and one in progress.
  insert into public.workouts (user_id, routine_id, started_at) values (b, v_copy, now() - interval '1 day')
  returning id into v_workout;
  insert into public.workout_exercises (workout_id, routine_exercise_id, gymbro_exercise_id, position)
  values (v_workout, v_copy_e1, g[1], 1), (v_workout, v_copy_e2, g[2], 2);

  -- The source's time with microseconds, as the database keeps it.
  update public.routines
     set content_changed_at = date_trunc('second', now()) - interval '1 minute' + interval '123456 microseconds'
   where id = v_src;

  -- Now the copy has an update, from the author, with the source's time.
  perform pg_temp.assert_eq('the copy has an update from the author',
    pg_temp.scalar_as(b, format($q$select format('%%s|%%s|%%s|%%s', count(*), max(source_routine_id::text),
                                   max(author_user_name), max(author_id::text))
                                  from public.get_routine_copy_update(%L)$q$, v_copy)),
    format('1|%s|%s|%s', v_src, v_handle, a));
  v_seen := pg_temp.scalar_as(b, format($q$select source_changed_at from public.get_routine_copy_update(%L)$q$, v_copy))::timestamptz;
  perform pg_temp.assert_eq('with the source''s content time',
    (v_seen = (select content_changed_at from public.routines where id = v_src))::text, 'true');

  -- Nobody but the copy's owner learns of it or updates it; anon can't call.
  perform pg_temp.assert_eq('the stranger learns nothing',
    pg_temp.scalar_as(d, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');
  perform pg_temp.assert_eq('the author learns nothing of someone else''s copy',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');
  perform pg_temp.assert_eq('a routine that is not a copy has no update',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_src)), '0');
  v_before := (select string_agg(format('%s:%s:%s', id, position, notes), ',' order by position)
                 from public.routine_exercises where routine_id = v_copy);
  perform pg_temp.expect_error(d, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy, v_seen),
    'routine not found or not owned');
  perform pg_temp.expect_error(a, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy, v_seen),
    'routine not found or not owned');
  perform pg_temp.expect_error(null, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy, v_seen),
    'permission denied');
  perform pg_temp.expect_error(null, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy),
    'permission denied');
  perform pg_temp.expect_error(b, format($q$select public.update_routine_copy(%L, null)$q$, v_copy),
    'expected source time required');
  perform pg_temp.expect_error(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_src, v_seen),
    'routine not found or not owned');

  -- The source changed again after the time the app saw: refused with PT409.
  begin
    perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy, v_seen - interval '1 minute'));
    raise exception 'ASSERT FAILED: an update with a stale time went through';
  exception when sqlstate 'PT409' then
    if sqlerrm !~ 'source routine changed' then
      raise exception 'ASSERT FAILED: stale update said [%]', sqlerrm;
    end if;
  end;
  perform pg_temp.assert_eq('the refused calls changed nothing',
    (select string_agg(format('%s:%s:%s', id, position, notes), ',' order by position)
       from public.routine_exercises where routine_id = v_copy), v_before);

  -- The time must come back exactly as read: the same instant cut to
  -- milliseconds (what a JavaScript Date keeps) is another version, refused.
  begin
    perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy,
      date_trunc('milliseconds', v_seen)));
    raise exception 'ASSERT FAILED: an update with the time cut to milliseconds went through';
  exception when sqlstate 'PT409' then null;
  end;

  -- Updated: exactly the source's exercises, order and sets, matched in place.
  -- Source now: g1 (2 sets), g3; RIR and notes stay out (someone else's). The
  -- time is sent back as the text the API gave (JSON, as PostgREST writes it).
  perform pg_temp.assert_eq('the API text of the source time keeps its microseconds',
    (pg_temp.scalar_as(b, format($q$select to_jsonb(source_changed_at) #>> '{}' from public.get_routine_copy_update(%L)$q$, v_copy))
      ~ '\.123456')::text, 'true');
  perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L,
    (select to_jsonb(source_changed_at) #>> '{}' from public.get_routine_copy_update(%L))::text::timestamptz)$q$,
    v_copy, v_copy));
  perform pg_temp.assert_eq('the copy has the source''s exercises, order and sets, without notes or RIR',
    (select string_agg(format('%s@%s:%s[%s]', array_position(g, re.gymbro_exercise_id), re.position,
              coalesce(re.notes, '-'),
              (select string_agg(format('%s-%s/%s/%s', s.min_reps, s.max_reps, s.weight, coalesce(s.rir::text, '-')), ' '
                                 order by s.position)
                 from public.routine_exercise_sets s where s.routine_exercise_id = re.id)), ',' order by re.position)
       from public.routine_exercises re where re.routine_id = v_copy),
    -- The source's positions as they are (removing an exercise leaves a gap).
    '1@2:-[6-8/80.00/- 8-10/70.00/-],3@3:-[8-12//-]');
  perform pg_temp.assert_eq('the matching exercise is the same row',
    (select (id = v_copy_e1)::text from public.routine_exercises where routine_id = v_copy and gymbro_exercise_id = g[1]), 'true');
  perform pg_temp.assert_eq('the copier''s own exercise is gone',
    (select count(*)::text from public.routine_exercises where id in (v_copy_e2, v_copy_e4)), '0');
  perform pg_temp.assert_eq('workout history keeps the link to the kept exercise, and to the routine',
    (select string_agg(format('%s:%s', position, coalesce((routine_exercise_id = v_copy_e1)::text, 'null')), ',' order by position)
       from public.workout_exercises where workout_id = v_workout)
      || '|' || (select (routine_id = v_copy)::text from public.workouts where id = v_workout),
    '1:true,2:null|true');
  perform pg_temp.assert_eq('a finished workout keeps its data, with the link to the removed exercise nulled',
    (select string_agg(format('%s:%s:%s/%s', we.position, coalesce((we.routine_exercise_id = v_copy_e1)::text, 'null'),
                              ws.reps, ws.weight), ',' order by we.position)
       from public.workout_exercises we join public.workout_sets ws on ws.workout_exercise_id = we.id
      where we.workout_id = v_finished)
      || '|' || (select format('%s|%s', (routine_id = v_copy)::text, (finished_at = v_finished_at)::text)
                   from public.workouts where id = v_finished),
    '1:true:8/60.00,2:null:8/60.00|true|true');
  perform pg_temp.assert_eq('the copy keeps its own name and color',
    (select format('%s|%s', name, color) from public.routines where id = v_copy), 'Mi push|#abcdef');
  perform pg_temp.assert_eq('the copy is synced to the source''s time, with no update left',
    (select (source_synced_at = v_seen)::text from public.routines where id = v_copy)
      || '|' || pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)),
    'true|0');
  perform pg_temp.assert_eq('the source is untouched',
    (select string_agg(format('%s@%s:%s', array_position(g, gymbro_exercise_id), position, coalesce(notes, '-')), ','
                       order by position)
       from public.routine_exercises where routine_id = v_src), '1@2:codos cerrados,3@3:-');

  -- Idempotent: the same call again changes nothing.
  v_before := (select string_agg(format('%s:%s', id, position), ',' order by position)
                 from public.routine_exercises where routine_id = v_copy);
  perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy, v_seen));
  perform pg_temp.assert_eq('a repeated update changes nothing',
    (select string_agg(format('%s:%s', id, position), ',' order by position)
       from public.routine_exercises where routine_id = v_copy), v_before);

  -- Duplicates of an exercise are matched by their order: the copy's first g1
  -- is the source's first, the second the second.
  v_dup := pg_temp.scalar_as(a, $q$select id from public.create_routine('Dup', '#112233', null)$q$)::uuid;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L, %L]::uuid[])$q$,
    v_dup, g[1], g[1]));
  v_dup_copy := pg_temp.scalar_as(b, format($q$select public.import_routine(%L, %L)$q$, v_dup, v_b_split))::uuid;
  select id into v_x from public.routine_exercises where routine_id = v_dup_copy and position = 1;
  select id into v_y from public.routine_exercises where routine_id = v_dup_copy and position = 2;
  update public.routines set source_synced_at = now() - interval '1 hour' where id = v_dup_copy;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_dup, g[2]));
  -- Source now g1, g2, g1 (the second g1 moved after g2).
  perform pg_temp.scalar_as(a, format($q$select public.reorder_routine_exercises(%L,
    (select array_agg(id order by case when gymbro_exercise_id = %L then 2 when position = 1 then 1 else 3 end)
       from public.routine_exercises where routine_id = %L))$q$, v_dup, g[2], v_dup));
  perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L,
    (select source_changed_at from public.get_routine_copy_update(%L)))$q$, v_dup_copy, v_dup_copy));
  perform pg_temp.assert_eq('duplicates matched by order',
    (select string_agg(format('%s@%s:%s', array_position(g, gymbro_exercise_id), position,
              case id when v_x then 'x' when v_y then 'y' else 'new' end), ',' order by position)
       from public.routine_exercises where routine_id = v_dup_copy),
    '1@1:x,2@2:new,1@3:y');

  -- A copy of your own routine keeps the notes and RIR when updated.
  v_own := pg_temp.scalar_as(b, $q$select id from public.create_routine('Legs', '#112233', null)$q$)::uuid;
  perform pg_temp.scalar_as(b, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_own, g[1]));
  v_own_copy := pg_temp.scalar_as(b, format($q$select public.import_routine(%L, %L)$q$, v_own, v_b_split))::uuid;
  update public.routines set source_synced_at = now() - interval '1 hour' where id = v_own_copy;
  update public.routine_exercises set notes = 'mis notas' where routine_id = v_own;
  update public.routine_exercise_sets s set rir = 1
    from public.routine_exercises re where re.id = s.routine_exercise_id and re.routine_id = v_own;
  perform pg_temp.assert_eq('a copy of your own routine has an update, by you',
    pg_temp.scalar_as(b, format($q$select format('%%s|%%s', count(*), max(author_id::text))
                                  from public.get_routine_copy_update(%L)$q$, v_own_copy)), format('1|%s', b));
  perform pg_temp.scalar_as(b, format($q$select public.update_routine_copy(%L,
    (select source_changed_at from public.get_routine_copy_update(%L)))$q$, v_own_copy, v_own_copy));
  perform pg_temp.assert_eq('your own copy keeps notes and RIR',
    (select format('%s|%s', re.notes, s.rir) from public.routine_exercises re
       join public.routine_exercise_sets s on s.routine_exercise_id = re.id where re.routine_id = v_own_copy),
    'mis notas|1.0');

  -- The routines of a copied split are synced too.
  v_split_copy := pg_temp.scalar_as(b, format($q$select public.import_split(%L, 'Copia')$q$, v_src_split))::uuid;
  perform pg_temp.assert_eq('a copied split''s routines are synced to their sources',
    (select string_agg((c.source_synced_at = s.content_changed_at)::text, ',')
       from public.routines c join public.routines s on s.id = c.source_routine_id
      where c.split_id = v_split_copy), 'true,true');

  -- Only while the source is still visible: a private split, an archived
  -- routine or a deleted one gives no update, and the update is refused.
  update public.routines set source_synced_at = now() - interval '3 hours' where id = v_copy;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'private')$q$, v_src_split));
  perform pg_temp.assert_eq('a source no longer visible gives no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');
  perform pg_temp.expect_error(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_copy,
    (select content_changed_at from public.routines where id = v_src)), 'source routine not found or unavailable');
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'gymbros')$q$, v_src_split));
  perform pg_temp.assert_eq('visible again, the update is back',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '1');
  update public.routines set archived_at = now() where id = v_src;
  perform pg_temp.assert_eq('an archived source gives no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');
  delete from public.routines where id = v_src;
  perform pg_temp.assert_eq('a deleted source gives no update and leaves no synced time',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy))
      || '|' || (select (source_synced_at is null)::text from public.routines where id = v_copy), '0|true');
  perform pg_temp.expect_error(b, format($q$select public.update_routine_copy(%L, now())$q$, v_copy),
    'source routine not found or unavailable');

  raise exception 'ROLLBACK_TEST: routine_copy_sync ok';
end $$;
