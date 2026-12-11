-- delete_my_account() deletes the caller's account and everything that is
-- theirs at once: the auth user, the profile, splits, routines, workouts
-- (finished ones too, also those of a routine), friendships, trainer links and
-- the profile picture. Someone else's data stays as it was: the copies they made
-- of the deleted person's routines are theirs and stay, without an author
-- (get_routine_source_author says nothing). Anon can't call it. Needs _helpers.sql.
--   deleted = a, gymbro and copier = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_routine uuid;
  v_split uuid;
  v_b_split uuid;
  v_copy uuid;
  v_b_routine uuid;
  v_workout uuid;
  v_routine_workout uuid;
  v_b_workout uuid;
  v_exercise uuid;
  v_b_counts text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  update public.custom_users set profile_privacy = 'public', user_name = 'del_' || substr(md5(a::text), 1, 8)
   where id = a;

  -- a's routine, in a public split, and b's copy of it.
  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));
  v_b_split := pg_temp.scalar_as(b, $q$select public.ensure_default_split()$q$)::uuid;
  v_copy := pg_temp.scalar_as(b,
    format($q$select public.import_routine(%L, %L)$q$, v_routine, v_b_split))::uuid;
  perform pg_temp.assert_eq('the copy shows its author before',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '1');
  v_b_routine := pg_temp.scalar_as(b,
    $q$select id from public.create_routine('Legs', '#445566', null)$q$)::uuid;

  -- a's finished workouts: one alone, one of the routine (its routine goes too).
  v_workout := pg_temp.make_finished_workout(a, now() - interval '2 days', now() - interval '2 days' + interval '1 hour',
    array[now() - interval '2 days' + interval '10 minutes']);
  insert into public.workouts (user_id, routine_id, started_at)
  values (a, v_routine, now() - interval '1 day') returning id into v_routine_workout;
  insert into public.workout_exercises (workout_id, gymbro_exercise_id, position)
  values (v_routine_workout, (select id from public.gymbro_exercises order by id limit 1), 1)
  returning id into v_exercise;
  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (v_exercise, 1, 60, 10, true);
  update public.workouts set finished_at = now() - interval '1 day' + interval '1 hour' where id = v_routine_workout;
  v_b_workout := pg_temp.make_finished_workout(b, now() - interval '3 days', now() - interval '3 days' + interval '1 hour',
    array[now() - interval '3 days' + interval '10 minutes']);

  -- Friendship, trainer links (a trains b with a's split) and both pictures.
  insert into public.friendships (requester_id, addressee_id, status) values (a, b, 'accepted');
  insert into public.trainer_gymbros (trainer_id, gymbro_id, status) values (a, b, 'active');
  insert into public.trainer_assignments (trainer_id, gymbro_id, split_id) values (a, b, v_split);
  insert into storage.objects (bucket_id, name, owner) values ('avatars', a || '/avatar', a), ('avatars', b || '/avatar', b);

  select format('%s|%s|%s|%s|%s', (select count(*) from public.splits where user_id = b),
    (select count(*) from public.routines r join public.splits s on s.id = r.split_id where s.user_id = b),
    (select count(*) from public.workouts where user_id = b),
    (select count(*) from public.workout_sets s join public.workout_exercises we on we.id = s.workout_exercise_id
       join public.workouts w on w.id = we.workout_id where w.user_id = b),
    (select count(*) from storage.objects where bucket_id = 'avatars' and name = b || '/avatar'))
    into v_b_counts;

  -- Anon is refused and nothing goes.
  perform pg_temp.expect_error(null, $q$select public.delete_my_account()$q$, 'permission denied');
  perform pg_temp.assert_eq('anon deleted nothing',
    (select count(*) from auth.users where id = a)::text, '1');

  perform pg_temp.scalar_as(a, $q$select public.delete_my_account()$q$);

  -- Everything of a is gone.
  perform pg_temp.assert_eq('the auth user', (select count(*) from auth.users where id = a)::text, '0');
  perform pg_temp.assert_eq('the profile', (select count(*) from public.custom_users where id = a)::text, '0');
  perform pg_temp.assert_eq('the splits', (select count(*) from public.splits where user_id = a)::text, '0');
  perform pg_temp.assert_eq('the routines',
    (select count(*) from public.routines where id = v_routine or split_id = v_split)::text, '0');
  perform pg_temp.assert_eq('the workouts', (select count(*) from public.workouts where user_id = a)::text, '0');
  perform pg_temp.assert_eq('the workout exercises',
    (select count(*) from public.workout_exercises where workout_id in (v_workout, v_routine_workout))::text, '0');
  perform pg_temp.assert_eq('the friendships',
    (select count(*) from public.friendships where a in (requester_id, addressee_id))::text, '0');
  perform pg_temp.assert_eq('the trainer links',
    (select count(*) from public.trainer_gymbros where a in (trainer_id, gymbro_id))::text
    || (select count(*) from public.trainer_assignments where a in (trainer_id, gymbro_id))::text, '00');
  perform pg_temp.assert_eq('the picture',
    (select count(*) from storage.objects where bucket_id = 'avatars' and name like a || '/%')::text, '0');

  -- b keeps everything, the copy too, now without an author.
  perform pg_temp.assert_eq('b''s account', (select count(*) from public.custom_users where id = b)::text, '1');
  perform pg_temp.assert_eq('b''s data',
    format('%s|%s|%s|%s|%s', (select count(*) from public.splits where user_id = b),
      (select count(*) from public.routines r join public.splits s on s.id = r.split_id where s.user_id = b),
      (select count(*) from public.workouts where user_id = b),
      (select count(*) from public.workout_sets s join public.workout_exercises we on we.id = s.workout_exercise_id
         join public.workouts w on w.id = we.workout_id where w.user_id = b),
      (select count(*) from storage.objects where bucket_id = 'avatars' and name = b || '/avatar')),
    v_b_counts);
  perform pg_temp.assert_eq('b''s copy stays, its source cleared',
    (select count(*) from public.routines where id = v_copy and source_routine_id is null and archived_at is null)::text, '1');
  perform pg_temp.assert_eq('b''s copy has no author',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '0');
  perform pg_temp.assert_eq('b''s own routine', (select count(*) from public.routines where id = v_b_routine)::text, '1');
  perform pg_temp.assert_eq('b''s workout', (select count(*) from public.workouts where id = v_b_workout)::text, '1');

  -- The function leaves storage refusing direct deletes again.
  perform pg_temp.assert_eq('the storage toggle is off after the call',
    current_setting('storage.allow_delete_query', true), 'false');

  -- Signed in as authenticated but with no user (no sub): refused.
  begin
    perform set_config('request.jwt.claims', json_build_object('role', 'authenticated')::text, true);
    perform set_config('request.jwt.claim.sub', '', true);
    perform set_config('role', 'authenticated', true);
    perform public.delete_my_account();
    reset role;
    raise exception 'ASSERT FAILED: delete_my_account without a user did not fail';
  exception when others then
    reset role;
    if sqlerrm !~* 'not authenticated' then
      raise exception 'ASSERT FAILED: delete_my_account without a user raised [%], expected /not authenticated/', sqlerrm;
    end if;
  end;
  perform pg_temp.assert_eq('b is still there after the call without a user',
    (select count(*) from auth.users where id = b)::text, '1');

  raise exception 'ROLLBACK_TEST: delete_my_account ok';
end $$;
