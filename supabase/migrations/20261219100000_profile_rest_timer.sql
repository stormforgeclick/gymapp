-- Default rest duration between sets, stored per profile (15s to 10m, default 90s).
alter table public.custom_users
  add column rest_timer_seconds integer not null default 90
  constraint custom_users_rest_timer_seconds_check
  check (rest_timer_seconds between 15 and 600);
