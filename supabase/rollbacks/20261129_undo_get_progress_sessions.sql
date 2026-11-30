-- Undoes 20261129010000_get_progress_sessions.sql: drops the function the
-- Progress dashboard reads from. It only reads data and nothing in the database
-- depends on it, so no data is touched. The app's Progress tab stops loading
-- until the migration is applied again (or the app is rolled back).
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

drop function if exists public.get_progress_sessions(text);
