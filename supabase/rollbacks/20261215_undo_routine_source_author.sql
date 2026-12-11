-- Undoes 20261215100000_routine_source_author.sql: drops
-- get_routine_source_author.
--
-- Data impact: none. routines.source_routine_id was already stored and stays.
-- The app has to be rolled back too: a copied routine asks for its author and
-- would fail with "Could not find the function
-- public.get_routine_source_author" (the screen still works; the author line
-- just doesn't show). Older apps never call it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.get_routine_source_author(uuid);

commit;
