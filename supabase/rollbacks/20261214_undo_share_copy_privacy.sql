-- Undoes 20261214100000_share_copy_privacy.sql: puts private.can_view_routine,
-- private.can_view_split, public.clone_split_for_user and public.import_routine
-- back exactly as they were before it (the baseline definitions with the
-- helpers in private since 20261031010000), read back from the database with
-- pg_get_functiondef.
--
-- Data impact: none is undone. Copies made meanwhile stay without the author's
-- notes and RIR, and without the archived routines. What comes back: copies
-- carry notes and RIR again, a split copy includes archived routines, and a
-- pending trainer assignment opens the split to the gymbro again. No app change
-- is needed: the app never relied on any of it.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

CREATE OR REPLACE FUNCTION private.can_view_routine(p_routine_id uuid, p_viewer_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.routines r
    join public.splits s on s.id = r.split_id
    where r.id = p_routine_id
      and r.archived_at is null
      and s.archived_at is null
      and (
        s.user_id = p_viewer_id
        or (
          private.can_view_profile(s.user_id, p_viewer_id)
          and (
            s.privacy = 'public'
            or (s.privacy = 'gymbros' and private.is_gymbro(s.user_id, p_viewer_id))
          )
        )
        or exists (
          select 1
          from public.trainer_assignments ta
          where ta.split_id = s.id
            and ta.gymbro_id = p_viewer_id
            and ta.status in ('pending', 'accepted')
        )
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION private.can_view_split(p_split_id uuid, p_viewer_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.splits s
    where s.id = p_split_id
      and (
        s.user_id = p_viewer_id
        or (
          s.archived_at is null
          and private.can_view_profile(s.user_id, p_viewer_id)
          and (
            s.privacy = 'public'
            or (s.privacy = 'gymbros' and private.is_gymbro(s.user_id, p_viewer_id))
          )
        )
        or exists (
          select 1
          from public.trainer_assignments ta
          where ta.split_id = s.id
            and ta.gymbro_id = p_viewer_id
            and ta.status in ('pending', 'accepted')
        )
      )
  );
$function$
;

CREATE OR REPLACE FUNCTION public.clone_split_for_user(p_source_split_id uuid, p_target_user_id uuid, p_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source_split public.splits%rowtype;
  v_source_routine public.routines%rowtype;
  v_source_exercise public.routine_exercises%rowtype;
  v_source_set public.routine_exercise_sets%rowtype;
  v_new_split_id uuid;
  v_new_routine_id uuid;
  v_new_exercise_id uuid;
begin
  select *
  into v_source_split
  from public.splits
  where id = p_source_split_id;

  if not found then
    raise exception 'Source split not found';
  end if;

  insert into public.splits (
    user_id,
    name,
    privacy,
    source_split_id
  )
  values (
    p_target_user_id,
    coalesce(nullif(trim(p_name), ''), v_source_split.name),
    'private',
    v_source_split.id
  )
  returning id into v_new_split_id;

  for v_source_routine in
    select *
    from public.routines
    where split_id = v_source_split.id
    order by position
  loop
    insert into public.routines (
      split_id,
      position,
      name,
      color,
      privacy,
      source_routine_id
    )
    values (
      v_new_split_id,
      v_source_routine.position,
      v_source_routine.name,
      v_source_routine.color,
      'private',
      v_source_routine.id
    )
    returning id into v_new_routine_id;

    for v_source_exercise in
      select *
      from public.routine_exercises
      where routine_id = v_source_routine.id
      order by position
    loop
      insert into public.routine_exercises (
        routine_id,
        gymbro_exercise_id,
        position,
        notes
      )
      values (
        v_new_routine_id,
        v_source_exercise.gymbro_exercise_id,
        v_source_exercise.position,
        v_source_exercise.notes
      )
      returning id into v_new_exercise_id;

      for v_source_set in
        select *
        from public.routine_exercise_sets
        where routine_exercise_id = v_source_exercise.id
        order by position
      loop
        insert into public.routine_exercise_sets (
          routine_exercise_id,
          position,
          min_reps,
          max_reps,
          rir,
          weight
        )
        values (
          v_new_exercise_id,
          v_source_set.position,
          v_source_set.min_reps,
          v_source_set.max_reps,
          v_source_set.rir,
          v_source_set.weight
        );
      end loop;
    end loop;
  end loop;

  return v_new_split_id;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.import_routine(p_source_routine_id uuid, p_target_split_id uuid, p_name text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_source_routine public.routines%rowtype;
  v_source_exercise public.routine_exercises%rowtype;
  v_source_set public.routine_exercise_sets%rowtype;
  v_new_routine_id uuid;
  v_new_exercise_id uuid;
  v_position integer;
begin
  perform 1
  from public.splits
  where id = p_target_split_id
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'Target split not found or not owned by current user';
  end if;

  select r.*
  into v_source_routine
  from public.routines r
  where r.id = p_source_routine_id;

  if not found
    or not private.can_view_routine(p_source_routine_id, auth.uid()) then
    raise exception 'Source routine not found or unavailable';
  end if;

  select coalesce(max(position), 0) + 1
  into v_position
  from public.routines
  where split_id = p_target_split_id;

  insert into public.routines (split_id, position, name, color, privacy, source_routine_id)
  values (
    p_target_split_id,
    v_position,
    coalesce(nullif(trim(p_name), ''), v_source_routine.name),
    v_source_routine.color,
    'private',
    v_source_routine.id
  )
  returning id into v_new_routine_id;

  for v_source_exercise in
    select * from public.routine_exercises
    where routine_id = v_source_routine.id
    order by position
  loop
    insert into public.routine_exercises (routine_id, gymbro_exercise_id, position, notes)
    values (v_new_routine_id, v_source_exercise.gymbro_exercise_id, v_source_exercise.position, v_source_exercise.notes)
    returning id into v_new_exercise_id;

    for v_source_set in
      select * from public.routine_exercise_sets
      where routine_exercise_id = v_source_exercise.id
      order by position
    loop
      insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, rir, weight)
      values (v_new_exercise_id, v_source_set.position, v_source_set.min_reps, v_source_set.max_reps, v_source_set.rir, v_source_set.weight);
    end loop;
  end loop;

  return v_new_routine_id;
end;
$function$
;

commit;
