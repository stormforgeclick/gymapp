-- Undoes 20261222100000_split_update_activity.sql: drops publish_split_update,
-- get_activity, mark_activity_read and the activity_items table (with its
-- policies and indexes).
--
-- Data impact: every activity item goes (who was told that a split changed,
-- and whether they read it). Splits, routines and everything else stay.
-- The app has to be rolled back too: "Finalizar" in Rutinas would fail to tell
-- the gymbros (the editing session stays open on the phone), and the bell on
-- Inicio and the Activity screen would fail to load. Older apps never call them.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.mark_activity_read(uuid[]);
drop function public.get_activity(integer);
drop function public.publish_split_update(uuid, uuid[]);
drop table public.activity_items;

commit;
