-- Edge cases of "Actualizar mi copia" (routine_copy_sync), beyond
-- routine_copy_sync.sql: copies made by a trainer assignment and by
-- duplicate_split are synced; pointing your own routine at a routine you cannot
-- view never tells you when it changed; and saving the same content again
-- (an identical update, an identical set of sets) is not a change, so a copy
-- shows no false update; the content time only moves forward; and a routine
-- pointing at itself is no copy. Needs _helpers.sql.
--   author/trainer = a, copier (gymbro) = b, stranger = d
-- pg_temp.snap(routine): "content time|synced time" of a routine, as stored.
create or replace function pg_temp.snap(p_routine uuid) returns text
language sql as $$
  select format('%s|%s', content_changed_at, coalesce(source_synced_at::text, 'null'))
    from public.routines where id = p_routine;
$$;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  -- A time nobody but the author could know: the hidden routine's.
  v_secret timestamptz := '2020-01-02 03:04:05+00';
  v_old timestamptz := '2021-05-06 07:08:09+00';
  g uuid[];
  v_split uuid;
  v_routine uuid;
  v_assignment uuid;
  v_trainer_copy_split uuid;
  v_trainer_copy uuid;
  v_dup_split uuid;
  v_dup_copy uuid;
  v_b_split uuid;
  v_mine uuid;
  v_hidden uuid;
  v_hidden_split uuid;
  v_seen text;
  v_src uuid;
  v_src_split uuid;
  v_copy uuid;
  v_e1 uuid;
  v_sets jsonb;
  v_self uuid;
  v_self_e uuid;
begin
  select array_agg(id order by id) into g
    from (select id from public.gymbro_exercises order by id limit 2) e;

  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(d);

  -- P2: a trainer assignment is copied (clone_split_for_user) while it is still
  -- pending, when the gymbro cannot view the trainer's private split yet. Once
  -- accepted the copy has no update; after the trainer changes it, it has one.
  update public.custom_users set profile_privacy = 'private' where id = a;
  v_routine := pg_temp.scalar_as(a, $q$select id from public.create_routine('Plan', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_routine, g[1]));
  update public.routines set content_changed_at = v_old where id = v_routine;
  insert into public.trainer_gymbros (trainer_id, gymbro_id, status) values (a, b, 'active');
  insert into public.trainer_assignments (trainer_id, gymbro_id, split_id, status)
  values (a, b, v_split, 'pending') returning id into v_assignment;
  v_trainer_copy_split := pg_temp.scalar_as(b, format($q$select public.accept_trainer_assignment(%L)$q$, v_assignment))::uuid;
  select id into v_trainer_copy from public.routines where split_id = v_trainer_copy_split;
  perform pg_temp.assert_eq('a trainer''s split, once accepted, is visible to the gymbro',
    pg_temp.scalar_as(b, format($q$select count(*) from public.routines where id = %L$q$, v_routine)), '1');
  perform pg_temp.assert_eq('a copy accepted from a trainer has no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_trainer_copy)), '0');
  update public.routines set source_synced_at = v_old where id = v_trainer_copy;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_routine, g[2]));
  perform pg_temp.assert_eq('after the trainer changes it, it has an update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_trainer_copy)), '1');

  -- P3: duplicating your own split syncs its routines to their sources.
  v_dup_split := pg_temp.scalar_as(a, format($q$select public.duplicate_split(%L, 'Copia')$q$, v_split))::uuid;
  select id into v_dup_copy from public.routines where split_id = v_dup_split;
  perform pg_temp.assert_eq('a duplicated split''s routine is synced to its source',
    (select (c.source_synced_at = s.content_changed_at)::text
       from public.routines c join public.routines s on s.id = c.source_routine_id where c.id = v_dup_copy), 'true');
  perform pg_temp.assert_eq('a duplicated split''s routine has no update',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_dup_copy)), '0');

  -- P4: b points their own routine at a routine of d they cannot view. The
  -- update itself is allowed (as before this migration), but b never learns
  -- the hidden routine's content time, neither in their row nor as an update.
  v_hidden := pg_temp.scalar_as(d, $q$select id from public.create_routine('Secreta', '#112233', null)$q$)::uuid;
  select split_id into v_hidden_split from public.routines where id = v_hidden;
  perform pg_temp.scalar_as(d, format($q$select public.set_split_privacy(%L, 'private')$q$, v_hidden_split));
  update public.routines set content_changed_at = v_secret where id = v_hidden;
  perform pg_temp.assert_eq('b cannot view the hidden routine',
    pg_temp.scalar_as(b, format($q$select count(*) from public.routines where id = %L$q$, v_hidden)), '0');
  v_b_split := pg_temp.scalar_as(b, $q$select public.ensure_default_split()$q$)::uuid;
  v_mine := pg_temp.scalar_as(b, $q$select id from public.create_routine('Mia', '#112233', null)$q$)::uuid;
  perform pg_temp.assert_eq('b can point their routine at it',
    pg_temp.scalar_as(b, format($q$with u as (update public.routines set source_routine_id = %L where id = %L returning 1)
                                  select count(*) from u$q$, v_hidden, v_mine)), '1');
  v_seen := pg_temp.scalar_as(b, format($q$select source_synced_at::text from public.routines where id = %L$q$, v_mine));
  perform pg_temp.assert_eq('pointing at an unviewable routine does not reveal its change time',
    (v_seen::timestamptz is distinct from v_secret)::text, 'true');
  perform pg_temp.assert_eq('and gives no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_mine)), '0');
  -- Inserting a routine already pointing at it reveals nothing either.
  perform pg_temp.assert_eq('an inserted routine pointing at it does not reveal its change time',
    pg_temp.scalar_as(b, format($q$with i as (
        insert into public.routines (split_id, position, name, color, privacy, source_routine_id)
        values (%L, 99, 'Otra', '#112233', 'private', %L) returning source_synced_at)
      select (source_synced_at is distinct from %L::timestamptz)::text from i$q$, v_b_split, v_hidden, v_secret)), 'true');
  -- If it becomes visible later, that is no false update: nothing changed since.
  perform pg_temp.scalar_as(d, format($q$select public.set_split_privacy(%L, 'public')$q$, v_hidden_split));
  update public.custom_users set profile_privacy = 'public' where id = d;
  perform pg_temp.assert_eq('the routine is now visible to b',
    pg_temp.scalar_as(b, format($q$select count(*) from public.routines where id = %L$q$, v_hidden)), '1');
  perform pg_temp.assert_eq('once visible, no false update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_mine)), '0');
  -- Pointing at a routine b can view takes its time, as a copy does.
  perform pg_temp.scalar_as(b, format($q$with u as (update public.routines set source_routine_id = null
    where id = %L returning 1) select count(*) from u$q$, v_mine));
  perform pg_temp.scalar_as(b, format($q$with u as (update public.routines set source_routine_id = %L where id = %L returning 1)
                                  select count(*) from u$q$, v_hidden, v_mine));
  perform pg_temp.assert_eq('pointing at a viewable routine takes its time',
    pg_temp.scalar_as(b, format($q$select (source_synced_at = %L::timestamptz)::text from public.routines where id = %L$q$,
      v_secret, v_mine)), 'true');

  -- P5: saving the same content again is not a change. A routine of a with an
  -- exercise with two sets, copied by b (gymbros).
  update public.custom_users set profile_privacy = 'gymbros' where id = a;
  insert into public.friendships (requester_id, addressee_id, status) values (a, b, 'accepted');
  v_src := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_src_split from public.routines where id = v_src;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'gymbros')$q$, v_src_split));
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_src, g[1]));
  select id into v_e1 from public.routine_exercises where routine_id = v_src;
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 6, "max_reps": 8, "weight": 80}, {"min_reps": 8, "max_reps": 10}]'::jsonb)$q$, v_e1));
  update public.routine_exercises set notes = 'codos' where id = v_e1;
  v_copy := pg_temp.scalar_as(b, format($q$select public.import_routine(%L, %L)$q$, v_src, v_b_split))::uuid;
  update public.routines set content_changed_at = v_old where id = v_src;
  update public.routines set source_synced_at = v_old where id = v_copy;
  v_seen := pg_temp.snap(v_src);

  -- The same values written again, row by row.
  update public.routine_exercises set notes = notes, position = position, gymbro_exercise_id = gymbro_exercise_id
   where id = v_e1;
  update public.routine_exercise_sets set min_reps = min_reps, max_reps = max_reps, weight = weight, rir = rir
   where routine_exercise_id = v_e1;
  perform pg_temp.assert_eq('an identical update does not move the content time', pg_temp.snap(v_src), v_seen);

  -- The set editor saving the same sets again (with their ids, as the app does).
  select jsonb_agg(jsonb_build_object('id', id, 'min_reps', min_reps, 'max_reps', max_reps, 'weight', weight)
                   order by position)
    into v_sets from public.routine_exercise_sets where routine_exercise_id = v_e1;
  perform pg_temp.assert_eq('the identical save returns the same sets',
    pg_temp.scalar_as(a, format($q$select string_agg(format('%%s:%%s:%%s-%%s/%%s', id, position, min_reps, max_reps, weight), ','
                                                   order by position)
                                  from public.replace_routine_exercise_sets(%L, %L::jsonb)$q$, v_e1, v_sets)),
    (select string_agg(format('%s:%s:%s-%s/%s', id, position, min_reps, max_reps, weight), ',' order by position)
       from public.routine_exercise_sets where routine_exercise_id = v_e1));
  perform pg_temp.assert_eq('saving identical sets does not move the content time', pg_temp.snap(v_src), v_seen);
  perform pg_temp.assert_eq('so the copy shows no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '0');

  -- A real change still counts: a different weight, or a different note.
  perform pg_temp.scalar_as(a, format($q$select count(*) from public.replace_routine_exercise_sets(%L, %L::jsonb)$q$,
    v_e1, jsonb_set(v_sets, '{0,weight}', '82.5')));
  perform pg_temp.assert_eq('a changed set moves the content time',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');
  perform pg_temp.assert_eq('and the copy has an update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_copy)), '1');
  update public.routines set content_changed_at = v_old where id = v_src;
  update public.routine_exercises set notes = 'codos cerrados' where id = v_e1;
  perform pg_temp.assert_eq('a changed note moves the content time',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');

  -- P6: the content time only moves forward. Another transaction that started
  -- later and already committed left a later time (here, an hour ahead): a
  -- change in this one still moves it past that, so a copy synced to the
  -- later time is told about this change too. Twice in this transaction,
  -- twice forward.
  update public.routines set content_changed_at = now() + interval '1 hour' where id = v_src;
  update public.routine_exercises set notes = 'codos abiertos' where id = v_e1;
  perform pg_temp.assert_eq('a change after a later time moves past it',
    (select (content_changed_at > now() + interval '1 hour')::text from public.routines where id = v_src), 'true');
  v_seen := pg_temp.snap(v_src);
  update public.routine_exercises set notes = 'codos' where id = v_e1;
  perform pg_temp.assert_eq('and again',
    (select (content_changed_at > split_part(v_seen, '|', 1)::timestamptz)::text from public.routines where id = v_src),
    'true');
  -- Within one transaction the usual time is now(), once: several changes
  -- leave it there.
  update public.routines set content_changed_at = v_old where id = v_src;
  update public.routine_exercises set notes = 'uno' where id = v_e1;
  update public.routine_exercises set notes = 'dos' where id = v_e1;
  perform pg_temp.assert_eq('several changes in one transaction leave now()',
    (select (content_changed_at = now())::text from public.routines where id = v_src), 'true');

  -- P7: a routine pointing at itself is no copy. b points their own routine,
  -- with an exercise and its sets, at itself and changes it: it shows no
  -- update and cannot be updated from itself (that would remove its sets).
  v_self := pg_temp.scalar_as(b, $q$select id from public.create_routine('Yo', '#112233', null)$q$)::uuid;
  perform pg_temp.scalar_as(b, format($q$select count(*) from public.add_routine_exercises(%L, array[%L]::uuid[])$q$,
    v_self, g[1]));
  perform pg_temp.scalar_as(b, format($q$with u as (update public.routines set source_routine_id = %L where id = %L returning 1)
                                  select count(*) from u$q$, v_self, v_self));
  update public.routines set source_synced_at = v_old where id = v_self;
  select id into v_self_e from public.routine_exercises where routine_id = v_self;
  perform pg_temp.scalar_as(b, format($q$select count(*) from public.replace_routine_exercise_sets(%L,
    '[{"min_reps": 5, "max_reps": 5, "weight": 100}, {"min_reps": 3, "max_reps": 3, "weight": 110}]'::jsonb)$q$, v_self_e));
  perform pg_temp.assert_eq('a routine pointing at itself has no update',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_copy_update(%L)$q$, v_self)), '0');
  perform pg_temp.expect_error(b, format($q$select public.update_routine_copy(%L, %L)$q$, v_self,
    (select content_changed_at from public.routines where id = v_self)), 'source routine not found or unavailable');
  perform pg_temp.assert_eq('and keeps its sets',
    (select string_agg(format('%s-%s/%s', min_reps, max_reps, weight), ' ' order by position)
       from public.routine_exercise_sets where routine_exercise_id = v_self_e), '5-5/100.00 3-3/110.00');

  raise exception 'ROLLBACK_TEST: routine_copy_sync_edges ok';
end $$;
