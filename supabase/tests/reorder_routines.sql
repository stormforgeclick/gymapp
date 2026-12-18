-- reorder_routines(split, ids): the owner reorders the active routines of a
-- split (the split edit mode on Routines). The ids must be exactly the split's
-- active routines; they take places 1..n in that order and the archived ones
-- keep their relative order after them (UNIQUE (split_id, position) counts
-- them). Refused, changing nothing, for wrong, missing, repeated or foreign
-- ids, for another user, for anon and for an archived split.
-- Needs _helpers.sql.
--   owner = a, stranger = b
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  v_split uuid;
  v_other_split uuid;
  v_push uuid;
  v_pull uuid;
  v_legs uuid;
  v_arms uuid;
  v_old uuid;
  v_foreign uuid;
  v_call text := $q$select public.reorder_routines(%L, %L::uuid[])$q$;
  v_state text;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  -- Push, Old (archived), Pull, Legs, Arms (archived), in that order.
  v_push := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_push;
  v_old := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Old', '#112233', %L)$q$, v_split))::uuid;
  v_pull := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Pull', '#112233', %L)$q$, v_split))::uuid;
  v_legs := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Legs', '#112233', %L)$q$, v_split))::uuid;
  v_arms := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Arms', '#112233', %L)$q$, v_split))::uuid;
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, v_old));
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, v_arms));

  -- The new order, with the archived ones after, in their relative order.
  perform pg_temp.scalar_as(a, format(v_call, v_split, array[v_legs, v_push, v_pull]));
  perform pg_temp.assert_eq('the new order is saved; the archived ones follow, in their order',
    (select string_agg(format('%s:%s', name, position), ',' order by position)
       from public.routines where split_id = v_split),
    'Legs:1,Push:2,Pull:3,Old:4,Arms:5');
  perform pg_temp.assert_eq('get_routines returns the new order',
    pg_temp.scalar_as(a, $q$select string_agg(name, ',') from public.get_routines('es')$q$),
    'Legs,Push,Pull');

  -- Same order again: nothing moves.
  perform pg_temp.scalar_as(a, format(v_call, v_split, array[v_legs, v_push, v_pull]));
  perform pg_temp.assert_eq('the same order keeps the places',
    (select string_agg(format('%s:%s', name, position), ',' order by position)
       from public.routines where split_id = v_split),
    'Legs:1,Push:2,Pull:3,Old:4,Arms:5');

  -- A routine of another split of the owner.
  v_other_split := pg_temp.scalar_as(a, $q$select public.create_split('Otro')$q$)::uuid;
  v_foreign := pg_temp.scalar_as(a, format($q$select id from public.create_routine('Foreign', '#112233', %L)$q$, v_other_split))::uuid;

  select string_agg(format('%s:%s:%s', id, position, archived_at is null), ',' order by id)
    into v_state from public.routines where split_id in (v_split, v_other_split);

  -- Wrong lists: missing, repeated, unknown, from another split, archived, null, empty.
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_push, v_pull]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull, v_legs, v_legs]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull, gen_random_uuid()]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull, v_foreign]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull, v_old]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_push, v_pull, null]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[]::uuid[]),
    'ids must be exactly the active routines of the split');
  perform pg_temp.expect_error(a, format($q$select public.reorder_routines(%L, null)$q$, v_split),
    'ids must be exactly the active routines of the split');

  -- Not the owner, not signed in, a split that does not exist.
  perform pg_temp.expect_error(b, format(v_call, v_split, array[v_push, v_pull, v_legs]),
    'split not found or not owned');
  perform pg_temp.expect_error(null, format(v_call, v_split, array[v_push, v_pull, v_legs]),
    'permission denied');
  perform pg_temp.expect_error(a, format(v_call, gen_random_uuid(), array[v_push, v_pull, v_legs]),
    'split not found or not owned');

  perform pg_temp.assert_eq('the refusals changed nothing',
    (select string_agg(format('%s:%s:%s', id, position, archived_at is null), ',' order by id)
       from public.routines where split_id in (v_split, v_other_split)),
    v_state);

  -- An archived split can't be reordered (its routines are archived with it).
  perform pg_temp.scalar_as(a, format($q$select public.set_active_split(%L)$q$, v_other_split));
  perform pg_temp.scalar_as(a, format($q$select public.archive_split(%L)$q$, v_split));
  select string_agg(format('%s:%s', id, position), ',' order by id)
    into v_state from public.routines where split_id = v_split;
  perform pg_temp.expect_error(a, format(v_call, v_split, array[v_legs, v_push, v_pull]),
    'split not found or not owned');
  perform pg_temp.expect_error(a, format(v_call, v_split, array[]::uuid[]),
    'split not found or not owned');
  perform pg_temp.assert_eq('the archived split''s routines did not move',
    (select string_agg(format('%s:%s', id, position), ',' order by id)
       from public.routines where split_id = v_split),
    v_state);

  raise exception 'ROLLBACK_TEST: reorder_routines passed';
end $$;
