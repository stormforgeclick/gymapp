-- Edges of publish_split_update and the Activity inbox (split_update_activity),
-- with everything public so only the friendship decides: only accepted gymbros
-- are told (not blocked, pending or rejected ones), each once; a block or an
-- archived split tells nobody and hides the items already sent; the recipient
-- can't move an item to someone else; a publish without routines keeps the
-- earlier ones; deleting the author's account takes their items.
-- Needs _helpers.sql.
--   owner = a, gymbro = b, blocked = c, pending from e, rejected from f
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  e uuid := gen_random_uuid();
  f uuid := gen_random_uuid();
  v_push uuid;
  v_split uuid;
  v_b_item uuid;
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);
  perform pg_temp.make_user(c);
  perform pg_temp.make_user(e);
  perform pg_temp.make_user(f);
  update public.custom_users set profile_privacy = 'public' where id in (a, b, c, e, f);
  insert into public.friendships (requester_id, addressee_id, status)
  values (a, b, 'accepted'), (a, c, 'blocked'), (e, a, 'pending'), (f, a, 'rejected');

  v_push := pg_temp.scalar_as(a, $q$select id from public.create_routine('Push', '#112233', null)$q$)::uuid;
  select split_id into v_split from public.routines where id = v_push;
  perform pg_temp.scalar_as(a, format($q$select public.set_split_privacy(%L, 'public')$q$, v_split));

  -- Only the accepted gymbro is told.
  perform pg_temp.assert_eq('only the accepted gymbro is told',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '1');
  perform pg_temp.assert_eq('the only item is b''s',
    (select string_agg((recipient_id = b)::text, ',') from public.activity_items where actor_id = a), 'true');
  select id into v_b_item from public.activity_items where recipient_id = b;

  -- A pair has one friendship row whichever way it goes, so a gymbro can't be
  -- found twice (publish_split_update also takes each recipient once).
  begin
    insert into public.friendships (requester_id, addressee_id, status) values (b, a, 'accepted');
    raise exception 'ASSERT FAILED: a second friendship row for the same pair was accepted';
  exception when unique_violation then
    null;
  end;

  -- Blocked: nobody is told and b's item hides, even with everything public.
  update public.friendships set status = 'blocked' where requester_id = a and addressee_id = b;
  perform pg_temp.assert_eq('a blocked gymbro is not told',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '0');
  perform pg_temp.assert_eq('a block hides b''s item and its unread count',
    pg_temp.scalar_as(b, $q$select format('%s|%s', (select count(*) from public.get_activity(50)),
      (select count(*) from public.activity_items where read_at is null))$q$), '0|0');
  update public.friendships set status = 'accepted' where requester_id = a and addressee_id = b;
  perform pg_temp.assert_eq('visible again once gymbros',
    pg_temp.scalar_as(b, $q$select count(*) from public.get_activity(50)$q$), '1');

  -- Without routines (null), the earlier ones stay.
  perform pg_temp.assert_eq('publish with null routines still tells b',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, null)$q$, v_split)), '1');
  perform pg_temp.assert_eq('the earlier routines stay',
    (select format('%s|%s', routine_names, routine_ids = array[v_push]) from public.activity_items where id = v_b_item),
    '{Push}|t');

  -- b can only set read_at.
  perform pg_temp.expect_error(b, format($q$with u as (update public.activity_items set recipient_id = %L where id = %L returning 1)
                                           select count(*) from u$q$, c, v_b_item), 'permission denied');
  perform pg_temp.assert_eq('still b''s',
    (select (recipient_id = b)::text from public.activity_items where id = v_b_item), 'true');

  -- An archived split tells nobody and its items hide.
  update public.splits set archived_at = now() where id = v_split;
  perform pg_temp.assert_eq('an archived split tells nobody',
    pg_temp.scalar_as(a, format($q$select public.publish_split_update(%L, array[%L]::uuid[])$q$, v_split, v_push)), '0');
  perform pg_temp.assert_eq('an archived split hides b''s item and its unread count',
    pg_temp.scalar_as(b, $q$select format('%s|%s', (select count(*) from public.get_activity(50)),
      (select count(*) from public.activity_items where read_at is null))$q$), '0|0');

  -- Deleting the author's account takes their items.
  perform pg_temp.scalar_as(a, $q$select public.delete_my_account()$q$);
  perform pg_temp.assert_eq('the author''s items went with the account',
    (select count(*)::text from public.activity_items where actor_id = a), '0');

  raise exception 'ROLLBACK_TEST: split_update_activity_edges ok';
end $$;
