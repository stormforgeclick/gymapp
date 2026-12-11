-- Undoes 20261218100000_delete_my_account.sql: drops delete_my_account.
--
-- Data impact: none for the accounts that exist. An account already deleted
-- through it does not come back (that delete is the point of the function).
-- The app has to be rolled back too: "Borrar cuenta" in Ajustes would fail with
-- "Could not find the function public.delete_my_account" and say that it could
-- not delete the account; nothing else uses it. Older apps never call it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.delete_my_account();

commit;
