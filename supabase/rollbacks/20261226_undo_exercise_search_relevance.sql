-- Undoes 20261226100000_exercise_search_relevance.sql: get_exercises goes back
-- to the baseline definition (ILIKE '%search%' on name_en or name_es, accents
-- and word order matter, alphabetical order). Same signature, result and
-- grants, so the app needs no change: the search just finds less again
-- ("jalon", "gluteo" and "press banca" find nothing) and sorts alphabetically.
--
-- Data impact: none (only the function changes).
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

CREATE OR REPLACE FUNCTION "public"."get_exercises"("p_language" "text", "p_category_id" "uuid" DEFAULT NULL::"uuid", "p_equipment_id" "uuid" DEFAULT NULL::"uuid", "p_muscle_group_id" "uuid" DEFAULT NULL::"uuid", "p_target_id" "uuid" DEFAULT NULL::"uuid", "p_limit" integer DEFAULT 20, "p_offset" integer DEFAULT 0, "p_search" "text" DEFAULT NULL::"text") RETURNS TABLE("id" "uuid", "name" "text", "image" "text", "category" "text", "equipment" "text", "gif_url" "text", "target" "text")
    LANGUAGE "sql"
    SET "search_path" TO 'public'
    AS $$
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
  WHERE
    (p_category_id IS NULL OR ge.category_id = p_category_id)
    AND (p_equipment_id IS NULL OR ge.equipment_id = p_equipment_id)
    AND (p_muscle_group_id IS NULL OR ge.muscle_group_id = p_muscle_group_id)
    AND (p_target_id IS NULL OR ge.target_id = p_target_id)
    AND (
      p_search IS NULL
      OR en.name_en ILIKE '%' || p_search || '%'
      OR en.name_es ILIKE '%' || p_search || '%'
    )
  ORDER BY
    CASE WHEN p_language = 'es' THEN COALESCE(en.name_es, en.name_en) ELSE en.name_en END ASC,
    ge.id ASC
  LIMIT LEAST(p_limit, 100)
  OFFSET p_offset;
$$;


ALTER FUNCTION "public"."get_exercises"("p_language" "text", "p_category_id" "uuid", "p_equipment_id" "uuid", "p_muscle_group_id" "uuid", "p_target_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text") OWNER TO "postgres";

GRANT ALL ON FUNCTION "public"."get_exercises"("p_language" "text", "p_category_id" "uuid", "p_equipment_id" "uuid", "p_muscle_group_id" "uuid", "p_target_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."get_exercises"("p_language" "text", "p_category_id" "uuid", "p_equipment_id" "uuid", "p_muscle_group_id" "uuid", "p_target_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_exercises"("p_language" "text", "p_category_id" "uuid", "p_equipment_id" "uuid", "p_muscle_group_id" "uuid", "p_target_id" "uuid", "p_limit" integer, "p_offset" integer, "p_search" "text") TO "service_role";

commit;
