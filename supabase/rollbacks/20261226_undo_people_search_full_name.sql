-- Undoes 20261226110000_people_search_full_name.sql: search_profiles goes back
-- to the baseline definition (a public profile matches only when its
-- @usuario, first name or last name, each on its own, starts with the search;
-- accents matter). Who can be found is the same either way. Same signature,
-- result and grants, so the app needs no change: "Juan Pérez" just finds
-- nobody again.
--
-- Data impact: none (only the function changes).
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

CREATE OR REPLACE FUNCTION "public"."search_profiles"("p_query" "text", "p_limit" integer DEFAULT 20, "p_offset" integer DEFAULT 0) RETURNS TABLE("id" "uuid", "user_name" "text", "first_name" "text", "last_name" "text", "avatar_url" "text", "relation" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  with q as (
    select lower(btrim(regexp_replace(coalesce(p_query, ''), '^@', ''))) as term
  )
  select u.id, u.user_name, u.first_name, u.last_name, u.avatar_url,
         public.gymbro_relation(auth.uid(), u.id) as relation
  from public.custom_users u, q
  where auth.uid() is not null
    and length(q.term) >= 2
    and u.id <> auth.uid()
    and u.user_name is not null
    and public.gymbro_relation(auth.uid(), u.id) <> 'blocked'
    and (
      (u.profile_privacy = 'public' and (
        starts_with(u.user_name, q.term)
        or starts_with(lower(coalesce(u.first_name, '')), q.term)
        or starts_with(lower(coalesce(u.last_name, '')), q.term)
      ))
      or (u.profile_privacy = 'gymbros' and u.user_name = q.term)
    )
  order by (u.user_name = q.term) desc, u.user_name
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;


ALTER FUNCTION "public"."search_profiles"("p_query" "text", "p_limit" integer, "p_offset" integer) OWNER TO "postgres";

REVOKE ALL ON FUNCTION "public"."search_profiles"("p_query" "text", "p_limit" integer, "p_offset" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."search_profiles"("p_query" "text", "p_limit" integer, "p_offset" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."search_profiles"("p_query" "text", "p_limit" integer, "p_offset" integer) TO "service_role";

commit;
