-- get_routine_source_author tells the owner of a copied routine who made the
-- routine it was copied from (for "Basada en la rutina de @juan"), only while
-- that routine is still visible to them. It also works for the routines of a
-- copied split (clone_split_for_user keeps source_routine_id), says nothing for
-- a routine that is not a copy, a copy of your own routine or someone else's
-- copy, and anon can't call it. Needs _helpers.sql.
--   author = a, copier = b, stranger = c
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  v_handle text := 'src_' || substr(md5(a::text), 1, 8);
  v_routine uuid;
  v_split uuid;
  v_target_split uuid;
  v_copy uuid;
  v_copy_split uuid;
  v_own_routine uuid;
  v_own_copy uuid;
  v_author text;
  v_archived uuid;
  v_forged uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(c);
  update public.custom_users
     set profile_privacy = 'public', user_name = v_handle, first_name = 'Juan', last_name = 'Pérez'
   where id = a;

  v_routine := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_routine;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));

  v_target_split := pg_temp.scalar_as(b, $q$select public.ensure_default_split()$q$)::uuid;
  v_copy := pg_temp.scalar_as(b,
    format($q$select public.import_routine(%L, %L)$q$, v_routine, v_target_split))::uuid;
  v_author := format('%s|%s|Juan|Pérez', a, v_handle);

  -- The copier sees the author of the source routine.
  perform pg_temp.assert_eq('author of an own copy of a visible routine',
    pg_temp.scalar_as(b, format(
      $q$select string_agg(format('%%s|%%s|%%s|%%s', id, user_name, first_name, last_name), ',')
           from public.get_routine_source_author(%L)$q$, v_copy)),
    v_author);

  -- The routines of a copied split are attributed the same way.
  v_copy_split := pg_temp.scalar_as(b, format($q$select public.import_split(%L, 'Copied split')$q$, v_split))::uuid;
  perform pg_temp.assert_eq('author of a routine of a copied split',
    pg_temp.scalar_as(b, format(
      $q$select string_agg(format('%%s|%%s|%%s|%%s', id, user_name, first_name, last_name), ',')
           from public.get_routine_source_author(
             (select id from public.routines where split_id = %L))$q$, v_copy_split)),
    v_author);

  -- Nobody but the copy's owner learns anything from it.
  perform pg_temp.assert_eq('a stranger asking about the copy',
    pg_temp.scalar_as(c, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '0');
  perform pg_temp.assert_eq('the author asking about the copy',
    pg_temp.scalar_as(a, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '0');
  perform pg_temp.expect_error(null,
    format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy), 'permission denied');

  -- A routine that is not a copy, and a copy of your own routine, have no author to show.
  v_own_routine := pg_temp.scalar_as(b,
    $q$select id from public.create_routine('Mine', '#445566', null)$q$)::uuid;
  perform pg_temp.assert_eq('a routine that is not a copy',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_own_routine)), '0');
  v_own_copy := pg_temp.scalar_as(b,
    format($q$select public.import_routine(%L, %L, 'Mine again')$q$, v_own_routine, v_target_split))::uuid;
  perform pg_temp.assert_eq('a copy of your own routine',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_own_copy)), '0');

  -- Nothing to tell for no routine or an unknown one.
  perform pg_temp.assert_eq('a null argument',
    pg_temp.scalar_as(b, $q$select count(*) from public.get_routine_source_author(null)$q$), '0');
  perform pg_temp.assert_eq('a random id',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, gen_random_uuid())), '0');

  -- A copy whose source_routine_id was forged to point at an archived routine
  -- of the author says nothing either.
  v_archived := pg_temp.scalar_as(a,
    format($q$select id from public.create_routine('Old', '#778899', %L)$q$, v_split))::uuid;
  update public.routines set archived_at = now() where id = v_archived;
  v_forged := pg_temp.scalar_as(b,
    $q$select id from public.create_routine('Forged', '#aabbcc', null)$q$)::uuid;
  perform pg_temp.assert_eq('the copier can set source_routine_id on their own routine',
    pg_temp.scalar_as(b, format(
      $q$with u as (update public.routines set source_routine_id = %L where id = %L returning 1) select count(*) from u$q$,
      v_archived, v_forged)), '1');
  perform pg_temp.assert_eq('a forged source that is archived',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_forged)), '0');

  -- A private profile hides the author, whatever the split says.
  update public.custom_users set profile_privacy = 'private' where id = a;
  perform pg_temp.assert_eq('the author''s profile became private',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '0');
  update public.custom_users set profile_privacy = 'public' where id = a;
  perform pg_temp.assert_eq('the author shows again once the profile is public',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '1');

  -- Once the source is no longer visible to the copier, the copy says nothing.
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'private')$q$, v_split));
  perform pg_temp.assert_eq('the source became private',
    pg_temp.scalar_as(b, format($q$select count(*) from public.get_routine_source_author(%L)$q$, v_copy)), '0');
  perform pg_temp.assert_eq('the source of a copied split became private',
    pg_temp.scalar_as(b, format(
      $q$select count(*) from public.get_routine_source_author(
           (select id from public.routines where split_id = %L))$q$, v_copy_split)), '0');

  raise exception 'ROLLBACK_TEST: routine_source_author ok';
end $$;
