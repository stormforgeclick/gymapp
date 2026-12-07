-- Drops set types (20261206210000_workout_set_type.sql). The person asked to drop
-- them: only working sets are logged anyway, so every logged set is a working
-- set and counts for volume and records. Set numbers are a plain 1..n again.
--
-- First the three functions that read set_type go back to their versions
-- without it:
--   * get_workout_exercises, as in 20261030000000_baseline.sql;
--   * get_progress_sessions, as in 20261129010000_get_progress_sessions.sql
--     (no warm-up filter: every done set with reps counts);
--   * prevent_finished_workout_set_changes, the 20261207100000 rule without the
--     type: on a finished workout the owner may change the weight and reps of a
--     set and delete it; everything else stays blocked.
-- Then the column and the enum go. Nothing else (no view or policy) uses them.
--
-- Data impact: the type of every logged set is lost; weight, reps and the rest
-- stay. Undo: supabase/rollbacks/20261208_undo_drop_workout_set_type.sql.

-- As in 20261030000000_baseline.sql.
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

-- As in 20261207100000_edit_finished_workouts.sql, without the type. An UPDATE
-- checks the workout the set comes from as well as the one it would go to, so a
-- set can't be moved out of a finished workout or into one.
CREATE OR REPLACE FUNCTION "public"."prevent_finished_workout_set_changes"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
declare
  v_workout_exercise_id uuid;
  v_finished_at timestamptz;
  v_old_finished_at timestamptz;
begin
  v_workout_exercise_id := coalesce(
    new.workout_exercise_id,
    old.workout_exercise_id
  );

  select w.finished_at
  into v_finished_at
  from public.workout_exercises we
  join public.workouts w on w.id = we.workout_id
  where we.id = v_workout_exercise_id;

  if tg_op = 'UPDATE' then
    select w.finished_at
    into v_old_finished_at
    from public.workout_exercises we
    join public.workouts w on w.id = we.workout_id
    where we.id = old.workout_exercise_id;
  end if;

  if v_finished_at is not null or v_old_finished_at is not null then
    -- The owner may delete a logged set...
    if tg_op = 'DELETE' then
      return old;
    end if;

    -- ...or correct its weight and reps, and nothing else.
    if tg_op = 'UPDATE'
       and (to_jsonb(new) - 'weight' - 'reps' - 'updated_at')
         = (to_jsonb(old) - 'weight' - 'reps' - 'updated_at') then
      return new;
    end if;

    raise exception 'Finished workout sets cannot be modified';
  end if;

  return coalesce(new, old);
end;
$$;

alter table public.workout_sets drop column set_type;
drop type public.workout_set_type;
