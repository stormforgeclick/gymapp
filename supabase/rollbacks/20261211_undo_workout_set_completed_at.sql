-- Undoes 20261211100000_workout_set_completed_at.sql: drops the trigger that
-- fills workout_sets.completed_at, then the column, and puts
-- get_workout_exercises and get_progress_sessions back as they were in
-- 20261208100000_drop_workout_set_type.sql.
--
-- Data impact: the time each set was checked is lost; nothing else changes. The
-- app has to be rolled back too, to the version before it sends completed_at
-- (an update that sends it would fail on the missing column). Older apps keep
-- working: they never read or send it.
--
-- Order: roll the app back first, and give phones time to upload what they
-- queued offline. A check queued by the new app keeps completed_at in its
-- saved change; sent after this script, it is refused (unknown column) and the
-- check is undone on that phone.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop trigger workout_sets_completed_at on public.workout_sets;
drop function private.set_workout_set_completed_at();

-- As in 20261208100000_drop_workout_set_type.sql (itself as in the baseline).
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

-- As in 20261129010000_get_progress_sessions.sql: one row per finished workout
-- and exercise, with the sets that were really done (marked as done, with reps).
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

alter table public.workout_sets drop column completed_at;

commit;
