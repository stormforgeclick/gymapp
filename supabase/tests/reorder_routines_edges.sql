-- Verifier probes for reorder_routines (S2): archived routines interleaved,
-- a gymbro who can see the split cannot reorder it, grants, archived-only split.
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_split uuid; v_b_split uuid; v_empty uuid;
  r1 uuid; x uuid; r2 uuid; y uuid; r3 uuid; e1 uuid; e2 uuid;
  v_state text; v_cc text;
  v_call text := $q$select public.reorder_routines(%L, %L::uuid[])$q$;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  r1 := pg_temp.scalar_as(a, $q$select id from public.create_routine('R1', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = r1;
  x  := pg_temp.scalar_as(a, format($q$select id from public.create_routine('X', '#112233', %L)$q$, v_split))::uuid;
  r2 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('R2', '#112233', %L)$q$, v_split))::uuid;
  y  := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Y', '#112233', %L)$q$, v_split))::uuid;
  r3 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('R3', '#112233', %L)$q$, v_split))::uuid;
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, x));
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, y));
  select string_agg(format('%s:%s', id, content_changed_at), ',' order by id) into v_cc
    from public.routines where split_id = v_split;
  perform pg_temp.scalar_as(a, format(v_call, v_split, array[r3, r1, r2]));
  perform pg_temp.assert_eq('interleaved archived follow in relative order',
    (select string_agg(format('%s:%s', name, position), ',' order by position) from public.routines where split_id = v_split),
    'R3:1,R1:2,R2:3,X:4,Y:5');
  perform pg_temp.assert_eq('content_changed_at unchanged',
    (select string_agg(format('%s:%s', id, content_changed_at), ',' order by id) from public.routines where split_id = v_split), v_cc);

  update public.custom_users set profile_privacy = 'gymbros' where id = a;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'gymbros')$q$, v_split));
  insert into public.friendships (requester_id, addressee_id, status) values (a, b, 'accepted');
  perform pg_temp.assert_eq('gymbro sees the routines',
    pg_temp.scalar_as(b, format($q$select count(*) from public.routines where split_id = %L and archived_at is null$q$, v_split)), '3');
  select string_agg(format('%s:%s', id, position), ',' order by id) into v_state from public.routines where split_id = v_split;
  perform pg_temp.expect_error(b, format(v_call, v_split, array[r1, r2, r3]), '^split not found or not owned$');
  v_b_split := pg_temp.scalar_as(b, $q$select public.create_split('B split')$q$)::uuid;
  perform pg_temp.expect_error(b, format(v_call, v_b_split, array[r1, r2, r3]), '^ids must be exactly the active routines of the split$');
  perform pg_temp.assert_eq('direct update by a gymbro touches nothing',
    pg_temp.scalar_as(b, format($q$with u as (update public.routines set position = position + 50 where split_id = %L returning 1) select count(*) from u$q$, v_split)), '0');
  perform pg_temp.expect_error(null, format(v_call, v_split, array[r3, r1, r2]), 'permission denied');
  perform pg_temp.assert_eq('positions unchanged after refusals',
    (select string_agg(format('%s:%s', id, position), ',' order by id) from public.routines where split_id = v_split), v_state);

  perform pg_temp.assert_eq('invoker, empty search_path, grants',
    (select format('%s|%s|%s|%s', p.prosecdef, p.proconfig,
        has_function_privilege('anon', p.oid, 'execute'), has_function_privilege('authenticated', p.oid, 'execute'))
       from pg_proc p where p.oid = 'public.reorder_routines(uuid, uuid[])'::regprocedure),
    'f|{"search_path=\"\""}|f|t');

  v_empty := pg_temp.scalar_as(a, $q$select public.create_split('Vacío')$q$)::uuid;
  e1 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('E1', '#112233', %L)$q$, v_empty))::uuid;
  e2 := pg_temp.scalar_as(a, format($q$select id from public.create_routine('E2', '#112233', %L)$q$, v_empty))::uuid;
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, e1));
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, e2));
  perform pg_temp.scalar_as(a, format(v_call, v_empty, array[]::uuid[]));
  perform pg_temp.assert_eq('archived-only split keeps order',
    (select string_agg(format('%s:%s', name, position), ',' order by position) from public.routines where split_id = v_empty), 'E1:1,E2:2');
  perform pg_temp.expect_error(a, format(v_call, v_empty, array[e1]), '^ids must be exactly the active routines of the split$');

  raise exception 'ROLLBACK_TEST: reorder_routines_edges passed';
end $$;
