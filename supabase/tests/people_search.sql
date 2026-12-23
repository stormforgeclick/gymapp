-- People search (20261226110000_people_search_full_name.sql): search_profiles
-- finds a public profile by its full name ("Juan Pérez", "juan perez"), with
-- accents and case ignored (the ñ stays a letter of its own). Who can be found
-- does not change: public profiles by name or @usuario, Gymbros-only profiles
-- only by their exact @usuario, private profiles never. Needs _helpers.sql.

-- User names (in the order search_profiles returns them) of the test's own
-- users p_ids, for p_query run as p_uid, joined by ','.
create or replace function pg_temp.people(p_uid uuid, p_query text, p_ids uuid[])
returns text language sql as $$
  select coalesce(pg_temp.scalar_as(p_uid, format(
    $q$select string_agg(t.user_name, ',' order by t.ord)
         from public.search_profiles(%L, 50) with ordinality
              as t(id, user_name, first_name, last_name, avatar_url, relation, ord)
        where t.id = any(%L::uuid[])$q$,
    p_query, p_ids)), '');
$$;

do $$
declare
  a uuid := gen_random_uuid();
  p_public uuid := gen_random_uuid();
  p_private uuid := gen_random_uuid();
  p_gymbros uuid := gen_random_uuid();
  p_maria uuid := gen_random_uuid();
  p_other uuid := gen_random_uuid();
  v_ids uuid[];
begin
  perform pg_temp.make_user(a);
  perform pg_temp.make_user(p_public);
  perform pg_temp.make_user(p_private);
  perform pg_temp.make_user(p_gymbros);
  perform pg_temp.make_user(p_maria);
  perform pg_temp.make_user(p_other);
  v_ids := array[a, p_public, p_private, p_gymbros, p_maria, p_other];

  update public.custom_users set user_name = 'zt_jp_public', first_name = 'Juan', last_name = 'Pérez',
         profile_privacy = 'public' where id = p_public;
  update public.custom_users set user_name = 'zt_jp_private', first_name = 'Juan', last_name = 'Pérez'
   where id = p_private; -- private, as every new profile
  update public.custom_users set user_name = 'zt_jp_gymbros', first_name = 'Juan', last_name = 'Pérez',
         profile_privacy = 'gymbros' where id = p_gymbros;
  update public.custom_users set user_name = 'zt_mjn', first_name = 'María José', last_name = 'Núñez',
         profile_privacy = 'public' where id = p_maria;
  -- Sorts before zt_jp_public and its first name starts with that user name.
  update public.custom_users set user_name = 'zt_jp_a', first_name = 'zt_jp_public', last_name = 'Otro',
         profile_privacy = 'public' where id = p_other;

  -- By full name: accents, case and extra spaces never matter.
  perform pg_temp.assert_eq('"Juan Pérez" finds the public Juan Pérez',
    pg_temp.people(a, 'Juan Pérez', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"juan perez" too',
    pg_temp.people(a, 'juan perez', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"JUAN PÉREZ" too',
    pg_temp.people(a, 'JUAN PÉREZ', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"  juan   perez " too',
    pg_temp.people(a, '  juan   perez ', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"maria jose nuñez" finds María José Núñez',
    pg_temp.people(a, 'maria jose nuñez', v_ids), 'zt_mjn');
  perform pg_temp.assert_eq('the ñ is a letter of its own',
    pg_temp.people(a, 'maria jose nunez', v_ids), '');

  -- By first or last name alone, as before (now without accents too).
  perform pg_temp.assert_eq('"Juan" finds the public one',
    pg_temp.people(a, 'Juan', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"Pérez" finds the public one',
    pg_temp.people(a, 'Pérez', v_ids), 'zt_jp_public');
  perform pg_temp.assert_eq('"perez" too',
    pg_temp.people(a, 'perez', v_ids), 'zt_jp_public');

  -- Who can be found does not change.
  perform pg_temp.assert_eq('a private profile is never found, not even by @usuario',
    pg_temp.people(a, 'zt_jp_private', v_ids), '');
  perform pg_temp.assert_eq('a Gymbros-only profile only by its exact @usuario',
    pg_temp.people(a, 'zt_jp_gymbros', v_ids), 'zt_jp_gymbros');
  perform pg_temp.assert_eq('...with the @ too',
    pg_temp.people(a, '@zt_jp_gymbros', v_ids), 'zt_jp_gymbros');
  perform pg_temp.assert_eq('...in capitals too',
    pg_temp.people(a, '@ZT_JP_GYMBROS', v_ids), 'zt_jp_gymbros');
  perform pg_temp.assert_eq('...not by the start of it',
    pg_temp.people(a, 'zt_jp_gym', v_ids), '');

  -- Public profiles by the start of the @usuario; the exact one first, then by @usuario.
  perform pg_temp.assert_eq('public profiles by the start of the @usuario',
    pg_temp.people(a, '@zt_jp', v_ids), 'zt_jp_a,zt_jp_public');
  perform pg_temp.assert_eq('the exact @usuario first',
    pg_temp.people(a, 'zt_jp_public', v_ids), 'zt_jp_public,zt_jp_a');

  -- Yourself, one letter, and anon: nothing, as before.
  perform pg_temp.assert_eq('you never find yourself',
    pg_temp.people(p_public, 'juan perez', v_ids), '');
  perform pg_temp.assert_eq('one letter finds nothing',
    pg_temp.people(a, 'j', v_ids), '');
  perform pg_temp.expect_error(null, $q$select count(*) from public.search_profiles('juan perez')$q$,
    'permission denied');

  raise exception 'ROLLBACK_TEST: people_search ok';
end $$;
