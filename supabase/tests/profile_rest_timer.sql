-- Default rest duration per profile (20261219100000_profile_rest_timer.sql):
-- custom_users.rest_timer_seconds stores the user's rest countdown in seconds
-- (15 to 600, default 90). Needs _helpers.sql.
--   owner = a, stranger = b

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(b);

  perform pg_temp.assert_eq('rest_timer_seconds is a non-null integer',
    (select data_type || '/' || is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'custom_users' and column_name = 'rest_timer_seconds'),
    'integer/NO');

  perform pg_temp.assert_eq('new profile defaults to 90 seconds',
    (select rest_timer_seconds::text from public.custom_users where id = a),
    '90');

  -- Owner can update within the allowed bounds (15..600).
  perform pg_temp.assert_eq('owner can set minimum (15)',
    pg_temp.scalar_as(a, format($q$update public.custom_users set rest_timer_seconds = 15 where id = %L
      returning rest_timer_seconds::text$q$, a)), '15');

  perform pg_temp.assert_eq('owner can set 120',
    pg_temp.scalar_as(a, format($q$update public.custom_users set rest_timer_seconds = 120 where id = %L
      returning rest_timer_seconds::text$q$, a)), '120');

  perform pg_temp.assert_eq('owner can set maximum (600)',
    pg_temp.scalar_as(a, format($q$update public.custom_users set rest_timer_seconds = 600 where id = %L
      returning rest_timer_seconds::text$q$, a)), '600');

  -- Values outside 15..600 are rejected by the check constraint.
  perform pg_temp.expect_error(a,
    format($q$update public.custom_users set rest_timer_seconds = 14 where id = %L returning id$q$, a),
    'custom_users_rest_timer_seconds_check');
  perform pg_temp.expect_error(a,
    format($q$update public.custom_users set rest_timer_seconds = 0 where id = %L returning id$q$, a),
    'custom_users_rest_timer_seconds_check');
  perform pg_temp.expect_error(a,
    format($q$update public.custom_users set rest_timer_seconds = -10 where id = %L returning id$q$, a),
    'custom_users_rest_timer_seconds_check');
  perform pg_temp.expect_error(a,
    format($q$update public.custom_users set rest_timer_seconds = 601 where id = %L returning id$q$, a),
    'custom_users_rest_timer_seconds_check');

  -- Another user cannot change a's rest_timer_seconds.
  perform pg_temp.assert_eq('another user cannot update someone else rest_timer_seconds',
    coalesce(pg_temp.scalar_as(b, format($q$update public.custom_users set rest_timer_seconds = 45 where id = %L
      returning rest_timer_seconds::text$q$, a)), 'none'),
    'none');

  perform pg_temp.assert_eq('a still has 600 after b attempted update',
    (select rest_timer_seconds::text from public.custom_users where id = a),
    '600');

  raise exception 'ROLLBACK_TEST: profile_rest_timer ok';
end $$;
