-- Undoes 20261220100000_exercise_muscle_corrections.sql: drops the view
-- exercise_muscles and the corrections tables (their rows are lost; the
-- catalog is untouched). Roll back the app first: it reads the view.
-- Run against the database as the owner.
begin;
drop view public.exercise_muscles;
drop table public.exercise_muscle_correction_secondaries;
drop table public.exercise_muscle_corrections;
commit;
