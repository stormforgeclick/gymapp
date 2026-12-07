-- Set types: each logged set says what it was (normal, warm-up, drop set or a
-- set to failure). The person picks it during the workout by tapping the set
-- number; routines do not have it. Every set logged before this migration is
-- normal.
--
-- It is part of the set like weight and reps, so the existing RLS policies
-- (only the owner) and the trigger that freezes the sets of a finished workout
-- cover it without changes.
--
-- get_workout_exercises returns it with the rest of the set, and
-- get_progress_sessions leaves warm-ups out: a warm-up is not work, so it counts
-- for neither volume nor records. Drop sets and sets to failure count.
create type public.workout_set_type as enum ('normal', 'warmup', 'drop', 'failure');

alter table public.workout_sets
  add column set_type public.workout_set_type not null default 'normal';

-- Same as the baseline, plus set_type.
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
        'set_type', s.set_type,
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

-- Feeds the Progress dashboard: one row per finished workout and exercise, with
-- the sets that were really done (marked as done, with reps). Warm-ups are left
-- out, and an exercise with only warm-ups has no row. Every figure the
-- dashboard shows (estimated 1RM, volume, records, streak) is computed from
-- these rows in the app.
--
-- SECURITY INVOKER on purpose, like get_workout_exercises: the caller's own RLS
-- decides what is visible, so nobody can read another person's workouts. The
-- explicit user filter only keeps the planner on the (user_id, started_at) index.
-- Oldest first, which is the order a chart is drawn in.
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
             jsonb_build_object('weight', s.weight, 'reps', s.reps)
             order by s.position
           ) as sets
      from public.workout_sets s
     where s.workout_exercise_id = we.id
       and s.completed
       and s.reps > 0
       and s.set_type <> 'warmup'
  ) done
  where w.user_id = (select auth.uid())
    and w.finished_at is not null
    and done.sets is not null
  order by w.finished_at, we.position;
$$;

-- New functions are granted to anon by the schema's default privileges, and this
-- one is for signed-in people only.
revoke all on function public.get_progress_sessions(text) from public, anon;
grant execute on function public.get_progress_sessions(text) to authenticated, service_role;
