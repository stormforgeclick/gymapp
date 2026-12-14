-- Undoes 20261219100000_profile_rest_timer.sql: drops rest_timer_seconds from custom_users.
-- Run against the database as the owner after rolling back the app.
begin;
alter table public.custom_users drop column rest_timer_seconds;
commit;
