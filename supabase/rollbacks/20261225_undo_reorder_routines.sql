-- Undoes 20261225100000_reorder_routines.sql: drops reorder_routines.
--
-- Data impact: none. Routines already reordered keep their new places. The app
-- has to be rolled back too: dragging a routine in the split edit mode on
-- Routines would fail (the order goes back and it says it could not save).
-- Older apps never call it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.reorder_routines(uuid, uuid[]);

commit;
