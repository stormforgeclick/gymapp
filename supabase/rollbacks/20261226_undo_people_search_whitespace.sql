-- Undoes 20261226120000_people_search_whitespace.sql: search_profiles goes
-- back to the 20261226110000_people_search_full_name.sql definition (the
-- 2-character minimum is checked before tabs and newlines become spaces, and
-- decomposed accents are not folded). Who can be found is the same either
-- way. Same signature, result and grants, so the app needs no change.
--
-- Data impact: none (only the function changes).
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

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

commit;
