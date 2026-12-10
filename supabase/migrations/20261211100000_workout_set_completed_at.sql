-- When a set was done. A workout counts on the local day most of its sets were
-- checked (the app works that day out, in the phone's time zone), so each set
-- keeps the moment it was checked: completed_at.
--
-- The app sends the phone's time in the same update that checks the set, so a
-- set checked offline keeps the time it was checked, not the time it reached
-- the server. Apps installed before this change don't send it, so a trigger
-- fills it:
--   * checked (on insert, or turned from false to true) without a time: now();
--   * checked with a time: that time is kept;
--   * not checked (on insert, or turned to false): it is cleared.
-- Any other change (a new weight or reps, the mark sent again) leaves it as it
-- is. On a finished workout it can't change at all: the finished-workout guard
-- (workout_sets_block_finished_changes, which runs first by name) only lets the
-- weight and reps change.
--
-- The column is nullable and existing rows are not filled in: there is no
-- record of when an old set was done, and the app falls back to the day the
-- workout was started when no set of it has a time.
--
-- get_workout_exercises (the workout screen and the history detail) and
-- get_progress_sessions (Progress, the exercise chart, the history numbers)
-- return completed_at with each set. Both only gain a key in the json of each
-- set, so an app that doesn't read it keeps working.
--
-- Order: this goes to production before the update of the app that sends and
-- reads the time.

alter table public.workout_sets add column completed_at timestamptz;

comment on column public.workout_sets.completed_at is
  'When the set was checked as done (the phone''s time, or now() when the app sends none). Null while not done, and for sets done before this column existed.';

-- In the private schema: a trigger function has nothing to offer through the API.
create or replace function private.set_workout_set_completed_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.completed then
    new.completed_at := null;
  elsif new.completed_at is null and (tg_op = 'INSERT' or not old.completed) then
    new.completed_at := now();
  end if;
  return new;
end;
$$;

revoke all on function private.set_workout_set_completed_at() from public, anon;

create trigger workout_sets_completed_at
  before insert or update on public.workout_sets
  for each row execute function private.set_workout_set_completed_at();

-- As in 20261208100000_drop_workout_set_type.sql, plus completed_at in each set.
CREATE OR REPLACE FUNCTION "public"."get_workout_exercises"("p_workout_id" "uuid", "p_language" "text" DEFAULT 'es'::"text") RETURNS TABLE("id" "uuid", "gymbro_exercise_id" "uuid", "position" integer, "name" "text", "image" "text", "gif_url" "text", "muscle_group" "text", "equipment" "text", "sets" "jsonb")
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  select
    we.id, we.gymbro_exercise_id, we.position,
    case when p_language = 'es' then coalesce(en.name_es, en.name_en) else en.name_en end as name,
    ge.image,
    ge.gif_url,
    case when p_language = 'es' then coalesce(tg.name_es, tg.name_en) else tg.name_en end as muscle_group,
    case when p_language = 'es' then coalesce(eq.name_es, eq.name_en) else eq.name_en end as equipment,
    coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'position', s.position,
        'weight', s.weight,
        'reps', s.reps,
        'completed', s.completed,
        'completed_at', s.completed_at,
        'target_min_reps', rs.min_reps,
        'target_max_reps', rs.max_reps
      ) order by s.position)
      from public.workout_sets s
      left join public.routine_exercise_sets rs
        on rs.routine_exercise_id = we.routine_exercise_id
       and rs.position = s.position
      where s.workout_exercise_id = we.id
    ), '[]'::jsonb) as sets
  from public.workout_exercises we
  join public.workouts w on w.id = we.workout_id
  join public.gymbro_exercises ge on ge.id = we.gymbro_exercise_id
  join public.exercise_names en on en.id = ge.exercise_name_id
  left join public.targets tg on tg.id = ge.target_id
  left join public.equipment eq on eq.id = ge.equipment_id
  where we.workout_id = p_workout_id and w.user_id = auth.uid()
  order by we.position asc;
$$;

-- As in 20261208100000_drop_workout_set_type.sql, plus completed_at in each set.
create or replace function public.get_progress_sessions(p_language text default 'es')
returns table (
  workout_id uuid,
  routine_id uuid,
  started_at timestamptz,
  finished_at timestamptz,
  gymbro_exercise_id uuid,
  name text,
  muscle_group text,
  sets jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    w.id,
    w.routine_id,
    w.started_at,
    w.finished_at,
    we.gymbro_exercise_id,
    case when p_language = 'es' then coalesce(en.name_es, en.name_en) else en.name_en end,
    case when p_language = 'es' then coalesce(tg.name_es, tg.name_en) else tg.name_en end,
    done.sets
  from public.workouts w
  join public.workout_exercises we on we.workout_id = w.id
  join public.gymbro_exercises ge on ge.id = we.gymbro_exercise_id
  join public.exercise_names en on en.id = ge.exercise_name_id
  left join public.targets tg on tg.id = ge.target_id
  cross join lateral (
    select jsonb_agg(
             jsonb_build_object('weight', s.weight, 'reps', s.reps, 'completed_at', s.completed_at)
             order by s.position
           ) as sets
      from public.workout_sets s
     where s.workout_exercise_id = we.id
       and s.completed
       and s.reps > 0
  ) done
  where w.user_id = (select auth.uid())
    and w.finished_at is not null
    and done.sets is not null
  order by w.finished_at, we.position;
$$;

revoke all on function public.get_progress_sessions(text) from public, anon;
grant execute on function public.get_progress_sessions(text) to authenticated, service_role;
