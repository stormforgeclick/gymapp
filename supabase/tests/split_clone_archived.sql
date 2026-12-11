-- Copying a split (import_split, and a trainer assignment once accepted, both
-- through clone_split_for_user) leaves out its archived routines: they are not
-- shared, so they are not copied either. Needs _helpers.sql.
--   author = a, importer = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_kept uuid;
  v_archived uuid;
  v_split uuid;
  v_copy_split uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  update public.custom_users set profile_privacy = 'public' where id = a;

  v_kept := pg_temp.scalar_as(a,
    $q$select id from public.create_routine('Kept', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_kept;
  v_archived := pg_temp.scalar_as(a,
    format($q$select id from public.create_routine('Archived', '#445566', %L)$q$, v_split))::uuid;
  perform pg_temp.assert_eq('both routines are in the same split',
    (select count(*)::text from public.routines where split_id = v_split), '2');
  update public.routines set archived_at = now() where id = v_archived;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));

  v_copy_split := pg_temp.scalar_as(b, format($q$select public.import_split(%L, 'Copy')$q$, v_split))::uuid;
  perform pg_temp.assert_eq('the copy has only the routines that are not archived',
    (select string_agg(name, ',' order by position) from public.routines where split_id = v_copy_split), 'Kept');
  perform pg_temp.assert_eq('the source split still has both routines',
    (select count(*)::text from public.routines where split_id = v_split), '2');

  raise exception 'ROLLBACK_TEST: split_clone_archived ok';
end $$;
