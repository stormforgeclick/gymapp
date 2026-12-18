-- Undoes 20261224100000_duplicate_routine.sql: drops duplicate_routine.
--
-- Data impact: none. The routines already duplicated stay, as ordinary
-- routines of their split, in their places. The app has to be rolled back too:
-- "Duplicar rutina" in the routine's edit sheet would fail (it says it could
-- not duplicate). Older apps never call it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.duplicate_routine(uuid, text);

commit;
