-- Feeds the Progress dashboard: one row per finished workout and exercise, with
-- the sets that were really done (marked as done, with reps). Every figure the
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
