-- Exercise search ignores accents, matches words and sorts by relevance.
--
-- get_exercises keeps its signature, its result and its filters; only p_search
-- changes. Before, it was ILIKE '%search%' on name_en or name_es, so "jalon",
-- "gluteo" or "press banca" found nothing, and the list was alphabetical.
--
-- Now the search and the names are folded the same way: lower case, accents
-- off (á à ä â ã é è ë ê í ì ï î ó ò ö ô õ ú ù ü û ç), runs of spaces as one,
-- and the ñ kept as a letter of its own, as fold() in src/lib/text.ts does
-- ("muneca" does not find "muñeca"). The search splits into words, and an
-- exercise matches when every word appears (anywhere, any order) in its
-- English name or in its Spanish name (all the words in the same name). A
-- blank search is no search.
--
-- Results are ordered by relevance, then as before (the shown name, then id):
--   0 a name is exactly the search,
--   1 a name starts with the search,
--   2 every search word starts a word of a name (words split at anything
--     that is not a letter or a digit),
--   3 the rest.
-- An exercise takes the best of its two names. Without a search every
-- exercise is rank 0, so the list stays alphabetical. Paging (limit/offset)
-- runs on that order.
--
-- The fold is written inline instead of a helper: get_exercises is SECURITY
-- INVOKER and open to anon (the catalog is public), and anon has no USAGE on
-- the private schema; a helper in public would be a new RPC.
--
-- Undo: supabase/rollbacks/20261226_undo_exercise_search_relevance.sql.

create or replace function public.get_exercises(
  p_language text,
  p_category_id uuid default null::uuid,
  p_equipment_id uuid default null::uuid,
  p_muscle_group_id uuid default null::uuid,
  p_target_id uuid default null::uuid,
  p_limit integer default 20,
  p_offset integer default 0,
  p_search text default null::text
) returns table(id uuid, name text, image text, category text, equipment text, gif_url text, target text)
language sql
set search_path to 'public'
as $$
  WITH s AS (
    SELECT
      t.term,
      CASE WHEN t.term = '' THEN ARRAY[]::text[] ELSE string_to_array(t.term, ' ') END AS words
    FROM (
      SELECT regexp_replace(btrim(translate(lower(coalesce(p_search, '')),
               'áàäâãéèëêíìïîóòöôõúùüûçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÇÑ',
               'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuucñ')), '\s+', ' ', 'g') AS term
    ) t
  )
  SELECT
    ge.id,
    CASE WHEN p_language = 'es' THEN COALESCE(en.name_es, en.name_en) ELSE en.name_en END AS name,
    ge.image,
    CASE WHEN p_language = 'es' THEN COALESCE(c.name_es, c.name_en) ELSE c.name_en END AS category,
    CASE WHEN p_language = 'es' THEN COALESCE(eq.name_es, eq.name_en) ELSE eq.name_en END AS equipment,
    ge.gif_url,
    CASE WHEN p_language = 'es' THEN COALESCE(tg.name_es, tg.name_en) ELSE tg.name_en END AS target
  FROM gymbro_exercises ge
  JOIN exercise_names en ON en.id = ge.exercise_name_id
  LEFT JOIN categories c ON c.id = ge.category_id
  LEFT JOIN equipment eq ON eq.id = ge.equipment_id
  LEFT JOIN targets tg ON tg.id = ge.target_id
  CROSS JOIN s
  CROSS JOIN LATERAL (
    -- The best rank among the names that hold every word; null if none does.
    SELECT min(
      CASE
        WHEN f.folded = s.term THEN 0
        WHEN starts_with(f.folded, s.term) THEN 1
        WHEN NOT EXISTS (
          SELECT 1 FROM unnest(s.words) AS w(word)
          WHERE strpos(' ' || f.spaced,
                       ' ' || btrim(regexp_replace(w.word, '[^a-z0-9ñ]+', ' ', 'g'))) = 0
        ) THEN 2
        ELSE 3
      END) AS rank
    FROM (VALUES (en.name_en), (en.name_es)) AS n(raw)
    CROSS JOIN LATERAL (
      SELECT
        x.folded,
        regexp_replace(x.folded, '[^a-z0-9ñ]+', ' ', 'g') AS spaced
      FROM (
        SELECT regexp_replace(btrim(translate(lower(n.raw),
                 'áàäâãéèëêíìïîóòöôõúùüûçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÇÑ',
                 'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuucñ')), '\s+', ' ', 'g') AS folded
      ) x
    ) f
    WHERE n.raw IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM unnest(s.words) AS w(word) WHERE strpos(f.folded, w.word) = 0
      )
  ) m
  WHERE
    (p_category_id IS NULL OR ge.category_id = p_category_id)
    AND (p_equipment_id IS NULL OR ge.equipment_id = p_equipment_id)
    AND (p_muscle_group_id IS NULL OR ge.muscle_group_id = p_muscle_group_id)
    AND (p_target_id IS NULL OR ge.target_id = p_target_id)
    AND (s.term = '' OR m.rank IS NOT NULL)
  ORDER BY
    CASE WHEN s.term = '' THEN 0 ELSE m.rank END ASC,
    CASE WHEN p_language = 'es' THEN COALESCE(en.name_es, en.name_en) ELSE en.name_en END ASC,
    ge.id ASC
  LIMIT LEAST(p_limit, 100)
  OFFSET p_offset;
$$;

alter function public.get_exercises(text, uuid, uuid, uuid, uuid, integer, integer, text) owner to postgres;

-- Same grants as the baseline: the catalog is public.
grant all on function public.get_exercises(text, uuid, uuid, uuid, uuid, integer, integer, text) to anon;
grant all on function public.get_exercises(text, uuid, uuid, uuid, uuid, integer, integer, text) to authenticated;
grant all on function public.get_exercises(text, uuid, uuid, uuid, uuid, integer, integer, text) to service_role;
