-- "Editando · Finalizar": publish_split_update(split, routines) tells the owner's
-- gymbros who can see the split that it changed, with one activity item each
-- (activity_items). Only those gymbros, only the owner can publish, an unread
-- item of the same author and split is merged instead of repeated, each person
-- reads only their own items and can only mark them read, and nobody inserts or
-- deletes them directly. Deleting an account or a split takes its items with it.
-- Needs _helpers.sql.
--   owner = a, gymbros = b and c, stranger = d, pending request = e
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  d uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  v_push uuid;
  v_pull uuid;
  v_legs uuid;
  v_b_routine uuid;
  v_split uuid;
  v_b_item uuid;
  v_c_item uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(c);
  perform pg_temp.make_user(d);
  perform pg_temp.make_user(e);
  update public.custom_users set user_name = 'own_' || substr(md5(a::text), 1, 8),
                                 profile_privacy = 'gymbros'
   where id = a;
  insert into public.friendships (requester_id, addressee_id, status)
  values (a, b, 'accepted'), (c, a, 'accepted'), (a, e, 'pending');

  v_push := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_push;
  v_pull := pg_temp.scalar_as(a,
    format($q$select id from public.create_routine('Pull', '#112233', %L)$q$, v_split))::uuid;
  v_legs := pg_temp.scalar_as(a,
    format($q$select id from public.create_routine('Legs', '#112233', %L)$q$, v_split))::uuid;
  v_b_routine := pg_temp.scalar_as(b, $q$select id from public.create_routine('Mine', '#112233', null)$q$)::uuid;

  -- A private split (new splits start private) tells nobody.
  perform pg_temp.assert_eq('private split tells nobody',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '0');
  perform pg_temp.assert_eq('no item for a private split',
    (select count(*)::text from public.activity_items), '0');

  -- Shared with gymbros: b and c are told; the stranger, the pending request
  -- and the owner are not.
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'gymbros')$q$, v_split));
  perform pg_temp.assert_eq('gymbros who can view are told',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '2');
  perform pg_temp.assert_eq('one item for b and one for c',
    (select string_agg(case recipient_id when b then 'b' when c then 'c' else 'x' end, '' order by
       case recipient_id when b then 1 when c then 2 else 3 end) from public.activity_items), 'bc');
  perform pg_temp.assert_eq('the item says who, what and which routines',
    (select format('%s|%s|%s|%s|%s', actor_id = a, kind, split_id = v_split, routine_names, read_at is null)
       from public.activity_items where recipient_id = b), 't|split_updated|t|{Push}|t');
  perform pg_temp.assert_eq('the item keeps the split name',
    (select split_name from public.activity_items where recipient_id = b),
    (select name from public.splits where id = v_split));

  -- Only the owner publishes; anon can't even call it.
  perform pg_temp.expect_error(b, format($q$select public.publish_split_update(%L, array[]::uuid[])$q$, v_split),
    'split not found');
  perform pg_temp.expect_error(a, $q$select public.publish_split_update(gen_random_uuid(), array[]::uuid[])$q$,
    'split not found');
  perform pg_temp.expect_error(null, format($q$select public.publish_split_update(%L, array[]::uuid[])$q$, v_split),
    'permission denied');
  perform pg_temp.assert_eq('nothing new after the refused calls',
    (select count(*)::text from public.activity_items), '2');

  -- A second publish while unread merges into the same item: the routines of
  -- this publish first (in the split's order), then the earlier ones not
  -- repeated; time bumped. A routine of another split, or one that
  -- is archived, is left out.
  update public.activity_items set created_at = now() - interval '1 hour';
  perform pg_temp.scalar_as(a, format($q$select public.delete_routine(%L)$q$, v_legs));
  perform pg_temp.assert_eq('a merge still tells both',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L, %L, %L, %L]::uuid[])$q$,
      v_split, v_pull, v_push, v_legs, v_b_routine)), '2');
  perform pg_temp.assert_eq('merged, not duplicated',
    (select count(*)::text from public.activity_items), '2');
  perform pg_temp.assert_eq('routines merged, each once, of this split and not archived',
    (select format('%s|%s', routine_names, routine_ids = array[v_push, v_pull])
       from public.activity_items where recipient_id = b), '{Push,Pull}|t');
  perform pg_temp.assert_eq('time bumped',
    (select bool_and(created_at = now())::text from public.activity_items), 'true');

  -- Each person reads only their own items, through the table and get_activity.
  perform pg_temp.assert_eq('b reads one item',
    pg_temp.scalar_as(b, $q$select count(*) from public.activity_items$q$), '1');
  perform pg_temp.assert_eq('the author reads none',
    pg_temp.scalar_as(a, $q$select count(*) from public.activity_items$q$), '0');
  perform pg_temp.assert_eq('the stranger reads none',
    pg_temp.scalar_as(d, $q$select count(*) from public.activity_items$q$), '0');
  perform pg_temp.expect_error(null, $q$select count(*) from public.get_activity(50)$q$, 'permission denied');
  perform pg_temp.assert_eq('get_activity gives b their item with the author',
    pg_temp.scalar_as(b, $q$select format('%s|%s|%s', count(*), max(actor_user_name), max(split_name) is not null)
                            from public.get_activity(50)$q$),
    format('1|%s|t', 'own_' || substr(md5(a::text), 1, 8)));
  perform pg_temp.assert_eq('unread count of b',
    pg_temp.scalar_as(b, $q$select count(*) from public.activity_items where read_at is null$q$), '1');

  select id into v_b_item from public.activity_items where recipient_id = b;
  select id into v_c_item from public.activity_items where recipient_id = c;

  -- Marking read: only one's own items, only read_at, never back to unread.
  perform pg_temp.assert_eq('b can''t mark c''s item',
    pg_temp.scalar_as(b, format($q$select public.mark_activity_read(array[%L]::uuid[])$q$, v_c_item)), '0');
  perform pg_temp.assert_eq('b''s direct update of c''s item changes nothing',
    pg_temp.scalar_as(b, format($q$with u as (update public.activity_items set read_at = now() where id = %L returning 1)
                                  select count(*) from u$q$, v_c_item)), '0');
  perform pg_temp.assert_eq('c''s item is still unread',
    (select (read_at is null)::text from public.activity_items where id = v_c_item), 'true');
  perform pg_temp.assert_eq('b marks their item read',
    pg_temp.scalar_as(b, format($q$select public.mark_activity_read(array[%L]::uuid[])$q$, v_b_item)), '1');
  perform pg_temp.assert_eq('b has nothing unread',
    pg_temp.scalar_as(b, $q$select count(*) from public.activity_items where read_at is null$q$), '0');
  perform pg_temp.expect_error(b, format($q$with u as (update public.activity_items set split_name = 'x' where id = %L returning 1)
                                           select count(*) from u$q$, v_b_item), 'permission denied');
  perform pg_temp.expect_error(b, format($q$with u as (update public.activity_items set read_at = null where id = %L returning 1)
                                           select count(*) from u$q$, v_b_item), 'row-level security');
  perform pg_temp.expect_error(b, format($q$with u as (insert into public.activity_items (recipient_id, actor_id, split_id, split_name)
                                           values (%L, %L, %L, 'fake') returning 1) select count(*) from u$q$, b, a, v_split),
    'permission denied');
  perform pg_temp.expect_error(b, format($q$with u as (delete from public.activity_items where id = %L returning 1)
                                           select count(*) from u$q$, v_b_item), 'permission denied');
  perform pg_temp.assert_eq('b''s item untouched by the refused changes',
    (select format('%s|%s', split_name = (select name from public.splits where id = v_split), read_at is not null)
       from public.activity_items where id = v_b_item), 't|t');

  -- Once read, the next publish starts a new item for b; c's unread one merges.
  perform pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_legs));
  perform pg_temp.assert_eq('a new item for b after reading',
    (select count(*)::text from public.activity_items where recipient_id = b), '2');
  perform pg_temp.assert_eq('still one item for c',
    (select count(*)::text from public.activity_items where recipient_id = c), '1');

  -- A gymbro who can no longer see the split is not told: private profile.
  update public.custom_users set profile_privacy = 'private' where id = a;
  perform pg_temp.assert_eq('private profile tells nobody',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '0');
  update public.custom_users set profile_privacy = 'gymbros' where id = a;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'private')$q$, v_split));
  perform pg_temp.assert_eq('split private again tells nobody',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '0');
  -- Someone without gymbros tells nobody, even with everything public.
  update public.custom_users set profile_privacy = 'public' where id = d;
  v_legs := pg_temp.scalar_as(d, $q$select id from public.create_routine('Solo', '#112233', null)$q$)::uuid;
  perform pg_temp.scalar_as(d, format($q$select public.set_split_privacy(%L, 'public')$q$,
    (select split_id from public.routines where id = v_legs)));
  perform pg_temp.assert_eq('no gymbros tells nobody',
    pg_temp.scalar_as(d, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$,
      (select split_id from public.routines where id = v_legs), v_legs)), '0');

  -- Deleting an account takes its items (as recipient and as author); deleting
  -- a split takes the items about it.
  delete from auth.users where id = b;
  perform pg_temp.assert_eq('b''s items went with b',
    (select count(*)::text from public.activity_items where recipient_id = b), '0');
  delete from public.splits where id = v_split;
  perform pg_temp.assert_eq('the split''s items went with the split',
    (select count(*)::text from public.activity_items), '0');

  raise exception 'ROLLBACK_TEST: split_update_activity ok';
end $$;
