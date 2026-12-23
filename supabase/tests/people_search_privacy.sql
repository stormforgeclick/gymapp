-- search_profiles: blocked users, accepted Gymbros searched by name, and
-- LIKE wildcards never widen results (S5). Needs _helpers.sql.
create or replace function pg_temp.people(p_uid uuid, p_query text)
returns text language sql as $$
  select coalesce(pg_temp.scalar_as(p_uid, format(
    $q$select string_agg(t.user_name, ',' order by t.ord)
         from public.search_profiles(%L, 50) with ordinality
              as t(id, user_name, first_name, last_name, avatar_url, relation, ord)
        where t.user_name like 'zv\_%%'$q$, p_query)), '');
$$;

do $$
declare
  a uuid := gen_random_uuid(); p uuid := gen_random_uuid();
  g uuid := gen_random_uuid(); b uuid := gen_random_uuid(); w uuid := gen_random_uuid();
  j uuid := gen_random_uuid(); n uuid := gen_random_uuid();
begin
  perform pg_temp.make_user(a); perform pg_temp.make_user(p);
  perform pg_temp.make_user(g); perform pg_temp.make_user(b); perform pg_temp.make_user(w);
  perform pg_temp.make_user(j); perform pg_temp.make_user(n);
  update public.custom_users set user_name='zv_a', first_name='Juan', last_name='Pérez', profile_privacy='public' where id=a;
  update public.custom_users set user_name='zv_pub', first_name='Juan', last_name='Pérez', profile_privacy='public' where id=p;
  update public.custom_users set user_name='zv_gb', first_name='Juan', last_name='Pérez', profile_privacy='gymbros' where id=g;
  update public.custom_users set user_name='zv_blk', first_name='Juan', last_name='Pérez', profile_privacy='public' where id=b;
  update public.custom_users set user_name='zv_pct', first_name='%juan', last_name='_x', profile_privacy='public' where id=w;
  -- A one-letter first name: one letter plus whitespace must not reach it.
  update public.custom_users set user_name='zv_jp', first_name='J', last_name='Pérez', profile_privacy='public' where id=j;
  -- A name stored decomposed (NFD): o + combining acute.
  update public.custom_users set user_name='zv_nfd', first_name='Lía', last_name=E'Go\u0301mez', profile_privacy='public' where id=n;
  insert into public.friendships(requester_id, addressee_id, status) values (b, a, 'blocked');
  insert into public.friendships(requester_id, addressee_id, status) values (a, g, 'accepted');

  perform pg_temp.assert_eq('blocked never found by full name', pg_temp.people(a, 'juan perez'), 'zv_pub');
  perform pg_temp.assert_eq('blocked never found by exact @usuario', pg_temp.people(a, 'zv_blk'), '');
  perform pg_temp.assert_eq('accepted Gymbros-only not by full name', pg_temp.people(a, 'Juan Pérez'), 'zv_pub');
  perform pg_temp.assert_eq('accepted Gymbros-only still by exact @usuario', pg_temp.people(a, '@zv_gb'), 'zv_gb');
  perform pg_temp.assert_eq('% is literal', pg_temp.people(a, '%%'), '');
  perform pg_temp.assert_eq('_ is literal', pg_temp.people(a, 'j_an'), '');
  perform pg_temp.assert_eq('a name really starting with % matches', pg_temp.people(a, '%juan'), 'zv_pct');
  perform pg_temp.assert_eq('a tab does not beat the 2-character rule', pg_temp.people(a, E'j\t'), '');
  perform pg_temp.assert_eq('one letter + newline finds nobody', pg_temp.people(a, E'j\n'), '');
  perform pg_temp.assert_eq('one letter between spaces finds nobody', pg_temp.people(a, '  j '), '');
  perform pg_temp.assert_eq('one letter + mixed whitespace finds nobody', pg_temp.people(a, E'@j \t\r\n'), '');
  perform pg_temp.assert_eq('two letters still find the one-letter name', pg_temp.people(a, 'j p'), 'zv_jp');
  perform pg_temp.assert_eq('tabs inside the search act as one space', pg_temp.people(a, E'j\t\tpe'), 'zv_jp');
  perform pg_temp.assert_eq('decomposed (NFD) search finds Juan Pérez', pg_temp.people(a, E'Juan Pe\u0301rez'), 'zv_pub');
  perform pg_temp.assert_eq('decomposed (NFD) stored name found by plain search', pg_temp.people(a, 'gomez'), 'zv_nfd');
  perform pg_temp.assert_eq('decomposed (NFD) stored name found by accented search', pg_temp.people(a, 'Lía Gómez'), 'zv_nfd');
  perform pg_temp.assert_eq('@usuario prefix unchanged', pg_temp.people(a, '@ZV_J'), 'zv_jp');

  raise exception 'ROLLBACK_TEST: people_search_privacy ok';
end $$;
