-- Exercise search (20261226100000_exercise_search_relevance.sql): get_exercises
-- ignores case and accents (the ñ stays a letter of its own), every word of the
-- search must appear in the name (any order), in Spanish or in English, and the
-- results come by relevance, then alphabetically: the exact name, then names
-- that start with the search, then names where every search word starts a
-- word, then the rest. Needs _helpers.sql.
--
-- The test builds its own exercises under a category of its own and passes it
-- as p_category_id, so the catalog of the seed never gets in the way.

-- Names (in the order the call returns them) of get_exercises(p_language,
-- <test category>, ..., p_search), joined by '|', run as p_uid.
create or replace function pg_temp.search_names(p_uid uuid, p_category uuid, p_language text, p_search text)
returns text language sql as $$
  select coalesce(pg_temp.scalar_as(p_uid, format(
    $q$select string_agg(t.name, '|' order by t.ord)
         from public.get_exercises(%L, %L, null, null, null, 100, 0, %L)
              with ordinality as t(id, name, image, category, equipment, gif_url, target, ord)$q$,
    p_language, p_category, p_search)), '');
$$;

do $$
declare
  a uuid := gen_random_uuid();
  v_category uuid;
  v_role uuid;
  v_name_id uuid;
  v_row record;
begin
  perform pg_temp.make_user(a);
  insert into public.categories (name_en, name_es) values ('zt search', 'zt búsqueda') returning id into v_category;

  for v_row in
    select * from (values
      ('zts01', 'lat pulldown to chest', 'Jalón al pecho'),
      ('zts02', 'behind neck pulldown', 'jalón tras nuca'),
      ('zts03', 'glute bridge', 'Puente de glúteo'),
      ('zts04', 'bench press', 'Press de banca'),
      ('zts05', 'incline bench press', 'Press banca inclinado'),
      ('zts06', 'flat barbell bench', 'press banca'),
      ('zts07', 'military push', 'Militar press con banca'),
      ('zts08', 'counter thing', 'Contrapress en sobrebanca'),
      ('zts09', 'military press', 'Press militar'),
      ('zts10', 'wrist curl', 'Curl de muñeca')
    ) as v(exercise_id, name_en, name_es)
  loop
    insert into public.exercises (id, name) values (v_row.exercise_id, v_row.name_en);
    insert into public.exercise_names (name_en, name_es) values (v_row.name_en, v_row.name_es) returning id into v_name_id;
    insert into public.gymbro_exercises (exercise_id, exercise_name_id, category_id)
    values (v_row.exercise_id, v_name_id, v_category);
  end loop;

  -- The catalog is public: the same for anon and for a signed-in user.
  foreach v_role in array array[null, a]::uuid[] loop
    -- Accents and case never matter.
    perform pg_temp.assert_eq('"jalón" finds both pulldowns',
      pg_temp.search_names(v_role, v_category, 'es', 'jalón'), 'Jalón al pecho|jalón tras nuca');
    perform pg_temp.assert_eq('"jalon" finds the same as "jalón"',
      pg_temp.search_names(v_role, v_category, 'es', 'jalon'), 'Jalón al pecho|jalón tras nuca');
    perform pg_temp.assert_eq('"JALON" too',
      pg_temp.search_names(v_role, v_category, 'es', 'JALON'), 'Jalón al pecho|jalón tras nuca');
    perform pg_temp.assert_eq('"gluteo" finds the glúteo one',
      pg_temp.search_names(v_role, v_category, 'es', 'gluteo'), 'Puente de glúteo');
    perform pg_temp.assert_eq('"GLÚTEO" too',
      pg_temp.search_names(v_role, v_category, 'es', 'GLÚTEO'), 'Puente de glúteo');

    -- The ñ is a letter of its own.
    perform pg_temp.assert_eq('"muneca" does not find muñeca',
      pg_temp.search_names(v_role, v_category, 'es', 'muneca'), '');
    perform pg_temp.assert_eq('"MUÑECA" finds muñeca',
      pg_temp.search_names(v_role, v_category, 'es', 'MUÑECA'), 'Curl de muñeca');

    -- Every word must appear, in any order; relevance first, then alphabetical:
    -- exact, starts with, every word starts a word, the rest.
    perform pg_temp.assert_eq('"press banca" by relevance',
      pg_temp.search_names(v_role, v_category, 'es', 'press banca'),
      'press banca|Press banca inclinado|Militar press con banca|Press de banca|Contrapress en sobrebanca');
    perform pg_temp.assert_eq('"Press  Banca " (case, extra spaces) the same',
      pg_temp.search_names(v_role, v_category, 'es', ' Press  Banca '),
      'press banca|Press banca inclinado|Militar press con banca|Press de banca|Contrapress en sobrebanca');
    perform pg_temp.assert_eq('"banca press" finds the same five (any order)',
      pg_temp.search_names(v_role, v_category, 'es', 'banca press'),
      'Militar press con banca|press banca|Press banca inclinado|Press de banca|Contrapress en sobrebanca');

    -- English and Spanish names, as before.
    perform pg_temp.assert_eq('Spanish list found by the English name',
      pg_temp.search_names(v_role, v_category, 'es', 'bridge'), 'Puente de glúteo');
    perform pg_temp.assert_eq('English list found by the Spanish name',
      pg_temp.search_names(v_role, v_category, 'en', 'puente gluteo'), 'glute bridge');
    -- Every word in the same name: "flat barbell bench" (es "press banca") has
    -- "bench" in one name and "press" in the other, so it is not a match.
    perform pg_temp.assert_eq('"bench press" in English by relevance',
      pg_temp.search_names(v_role, v_category, 'en', 'bench press'),
      'bench press|incline bench press');

    -- Without a search: everything, alphabetically, as before.
    perform pg_temp.assert_eq('no search lists all alphabetically',
      pg_temp.search_names(v_role, v_category, 'es', null),
      'Contrapress en sobrebanca|Curl de muñeca|Jalón al pecho|jalón tras nuca|Militar press con banca|'
      || 'press banca|Press banca inclinado|Press de banca|Press militar|Puente de glúteo');
    perform pg_temp.assert_eq('a blank search is no search',
      pg_temp.search_names(v_role, v_category, 'es', '   '),
      pg_temp.search_names(v_role, v_category, 'es', null));
  end loop;

  -- Paging still cuts the ordered list.
  perform pg_temp.assert_eq('limit and offset page the relevance order',
    pg_temp.scalar_as(a, format(
      $q$select string_agg(t.name, '|' order by t.ord)
           from public.get_exercises('es', %L, null, null, null, 2, 1, 'press banca')
                with ordinality as t(id, name, image, category, equipment, gif_url, target, ord)$q$,
      v_category)),
    'Press banca inclinado|Militar press con banca');

  raise exception 'ROLLBACK_TEST: exercise_search ok';
end $$;
