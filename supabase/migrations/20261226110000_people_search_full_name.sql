-- People search by full name.
--
-- search_profiles keeps its signature, its result, its order and who can be
-- found: public profiles by name or @usuario, Gymbros-only profiles only by
-- their exact @usuario, private profiles never (nor yourself, nor someone
-- blocked; at least 2 characters; signed-in users only).
--
-- Before, a public profile matched when its @usuario, its first name or its
-- last name started with the search, each on its own, so "Juan Pérez" found
-- nobody, and "perez" did not find "Pérez". Now the names and the search are
-- folded the same way as the exercise search (20261226100000): lower case,
-- accents off, runs of spaces as one, the ñ kept as a letter of its own. A
-- public profile also matches when its full name ("first last") starts with
-- the search, so "Juan Pérez", "juan perez" and "JUAN PÉREZ" find Juan Pérez.
-- The @usuario checks still use the search as typed, lower case, without the
-- @ (an @usuario only has a-z, 0-9 and _), so the Gymbros-only rule stays the
-- exact match it was.
--
-- Undo: supabase/rollbacks/20261226_undo_people_search_full_name.sql.

create or replace function public.search_profiles(p_query text, p_limit integer default 20, p_offset integer default 0)
returns table(id uuid, user_name text, first_name text, last_name text, avatar_url text, relation text)
language sql stable security definer
set search_path to ''
as $$
  with q as (
    select t.term,
           regexp_replace(translate(t.term,
             'áàäâãéèëêíìïîóòöôõúùüûçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÇÑ',
             'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuucñ'), '\s+', ' ', 'g') as name_term
    from (select lower(btrim(regexp_replace(coalesce(p_query, ''), '^@', ''))) as term) t
  )
  select u.id, u.user_name, u.first_name, u.last_name, u.avatar_url,
         public.gymbro_relation(auth.uid(), u.id) as relation
  from public.custom_users u
  cross join q
  cross join lateral (
    select
      max(case when n.part = 'first' then n.folded end) as first_name,
      max(case when n.part = 'last' then n.folded end) as last_name,
      max(case when n.part = 'full' then n.folded end) as full_name
    from (
      select v.part,
             regexp_replace(btrim(translate(lower(coalesce(v.raw, '')),
               'áàäâãéèëêíìïîóòöôõúùüûçÁÀÄÂÃÉÈËÊÍÌÏÎÓÒÖÔÕÚÙÜÛÇÑ',
               'aaaaaeeeeiiiiooooouuuucaaaaaeeeeiiiiooooouuuucñ')), '\s+', ' ', 'g') as folded
      from (values ('first', u.first_name),
                   ('last', u.last_name),
                   ('full', concat_ws(' ', u.first_name, u.last_name))) as v(part, raw)
    ) n
  ) f
  where auth.uid() is not null
    and length(q.term) >= 2
    and u.id <> auth.uid()
    and u.user_name is not null
    and public.gymbro_relation(auth.uid(), u.id) <> 'blocked'
    and (
      (u.profile_privacy = 'public' and (
        starts_with(u.user_name, q.term)
        or starts_with(f.first_name, q.name_term)
        or starts_with(f.last_name, q.name_term)
        or starts_with(f.full_name, q.name_term)
      ))
      or (u.profile_privacy = 'gymbros' and u.user_name = q.term)
    )
  order by (u.user_name = q.term) desc, u.user_name
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

alter function public.search_profiles(text, integer, integer) owner to postgres;

-- Same grants as the baseline: signed-in users only.
revoke all on function public.search_profiles(text, integer, integer) from public;
grant all on function public.search_profiles(text, integer, integer) to authenticated;
grant all on function public.search_profiles(text, integer, integer) to service_role;
