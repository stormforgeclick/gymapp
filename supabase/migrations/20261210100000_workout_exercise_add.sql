-- Adding an exercise during a workout, for that workout only: the routine stays
-- the same and the change lives in the history.
--
-- add_workout_exercise appends the exercise after the workout's last one, with
-- no routine exercise behind it (so its sets have no planned reps) and one empty
-- set to log. It takes the new row's id from the app, so sending the same add
-- again (an offline replay) returns that row instead of adding a second one.
--
-- SECURITY INVOKER: the caller's RLS applies to every row it reads or writes.
-- It locks the workout row first, so two adds at once get different positions.
-- That lock also needs the owner's UPDATE policy on workouts, which only covers
-- open workouts, so a finished or someone else's workout is simply not found.
--
-- Swapping an exercise needs no function: the app updates gymbro_exercise_id on
-- the same workout_exercises row (RLS lets only the owner; the finished-workout
-- guard refuses it once the workout is finished). The row keeps its
-- routine_exercise_id, so the planned reps stay on its sets.
-- workout_exercise_add_swap.sql tests both.

create or replace function public.add_workout_exercise(
  p_workout_id uuid,
  p_gymbro_exercise_id uuid,
  p_id uuid default gen_random_uuid()
) returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_workout_id uuid;
  v_position int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  -- The caller's own open workout, locked until the add is done.
  select w.id into v_workout_id
    from public.workouts w
   where w.id = p_workout_id
     and w.finished_at is null
     and private.owns_workout(w.id, auth.uid())
     for update;
  if v_workout_id is null then raise exception 'workout not found or not active'; end if;

  if not exists (select 1 from public.gymbro_exercises ge where ge.id = p_gymbro_exercise_id) then
    raise exception 'exercise not found';
  end if;

  -- Already added (a replay): nothing more to do.
  if exists (
    select 1 from public.workout_exercises we
     where we.id = p_id and we.workout_id = p_workout_id
  ) then
    return p_id;
  end if;

  select coalesce(max(we.position), 0) + 1 into v_position
    from public.workout_exercises we
   where we.workout_id = p_workout_id;

  insert into public.workout_exercises (id, workout_id, routine_exercise_id, gymbro_exercise_id, position)
  values (p_id, p_workout_id, null, p_gymbro_exercise_id, v_position);

  insert into public.workout_sets (workout_exercise_id, position, weight, reps, completed)
  values (p_id, 1, null, null, false);

  return p_id;
end;
$$;

-- New functions are granted to anon by the schema's default privileges, and this
-- one is for signed-in people only.
revoke all on function public.add_workout_exercise(uuid, uuid, uuid) from public, anon;
grant execute on function public.add_workout_exercise(uuid, uuid, uuid) to authenticated, service_role;
