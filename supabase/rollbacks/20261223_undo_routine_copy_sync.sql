-- Undoes 20261223100000_routine_copy_sync.sql: drops get_routine_copy_update,
-- update_routine_copy, the triggers that keep routines.content_changed_at and
-- routines.source_synced_at, their functions, and both columns, and puts back
-- replace_routine_exercise_sets as 20261209100000 left it (it writes the sets
-- again even when they are the same) and reorder_routine_exercises as the
-- baseline left it (it locks the routine before its exercises).
--
-- Data impact: when each routine's content last changed and which version of
-- its source each copy has go. The copies themselves (and any update already
-- made to them) stay. Re-applying the migration starts every routine at that
-- moment again, synced, so no copy shows an update until its source changes.
-- The app has to be rolled back too: the "Actualizar mi copia" banner on a
-- copy's routine screen would fail to load (and its button to update). Older
-- apps never call them.
--
-- Run it like the migration (supabase db push does not run files from this
-- folder): psql against the database, as the owner. Tested on the local database.

begin;

drop function public.update_routine_copy(uuid, timestamptz);
drop function public.get_routine_copy_update(uuid);
drop trigger routines_set_source_synced_at on public.routines;
drop trigger routine_exercise_sets_touch_content_on_update on public.routine_exercise_sets;
drop trigger routine_exercise_sets_touch_content on public.routine_exercise_sets;
drop trigger routine_exercises_touch_content_on_update on public.routine_exercises;
drop trigger routine_exercises_touch_content on public.routine_exercises;
drop function private.set_routine_source_synced_at();
drop function private.routine_exercise_sets_touch_content();
drop function private.routine_exercises_touch_content();
drop function private.touch_routine_content(uuid);
alter table public.routines
  drop column source_synced_at,
  drop column content_changed_at;

-- As in 20261209100000_replace_routine_exercise_sets_positions.sql (CREATE OR
-- REPLACE keeps its owner and grants).
create or replace function public.replace_routine_exercise_sets(
  p_routine_exercise_id uuid,
  p_sets jsonb
) returns table (id uuid, "position" integer, min_reps integer, max_reps integer, weight numeric)
language plpgsql
set search_path to 'public'
as $$
declare
  v_owned boolean;
  v_item jsonb;
  v_pos int := 0;
  v_id uuid;
  v_sent uuid[];
  v_unknown uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  select exists (
    select 1 from public.routine_exercises re
    join public.routines r on r.id = re.routine_id
    join public.splits s on s.id = r.split_id
    where re.id = p_routine_exercise_id and s.user_id = auth.uid()
  ) into v_owned;
  if not v_owned then raise exception 'routine exercise not found or not owned'; end if;

  -- One save of this exercise at a time: a second one waits and then sees the
  -- sets the first one left.
  perform 1 from public.routine_exercises re2 where re2.id = p_routine_exercise_id for update;

  -- A null list would get past the checks below and delete every set.
  if p_sets is null or jsonb_typeof(p_sets) <> 'array' or jsonb_array_length(p_sets) = 0 then
    raise exception 'at least one set required';
  end if;

  -- The sets sent with an id must be sets of this exercise; checked before
  -- anything changes.
  select coalesce(array_agg((e->>'id')::uuid), array[]::uuid[]) into v_sent
    from jsonb_array_elements(p_sets) e
   where e ? 'id' and (e->>'id') is not null;

  select x into v_unknown
    from unnest(v_sent) x
   where not exists (
     select 1 from public.routine_exercise_sets s1
      where s1.id = x and s1.routine_exercise_id = p_routine_exercise_id)
   limit 1;
  if v_unknown is not null then raise exception 'set % not found', v_unknown; end if;

  select x into v_unknown from unnest(v_sent) x group by x having count(*) > 1 limit 1;
  if v_unknown is not null then raise exception 'set % sent twice', v_unknown; end if;

  -- Free the positions: drop the sets left out, move the rest out of the way.
  delete from public.routine_exercise_sets s2
   where s2.routine_exercise_id = p_routine_exercise_id
     and s2.id <> all (v_sent);

  update public.routine_exercise_sets s3
     set position = s3.position + 1000000
   where s3.routine_exercise_id = p_routine_exercise_id;

  for v_item in select * from jsonb_array_elements(p_sets) loop
    v_pos := v_pos + 1;
    if v_item ? 'id' and (v_item->>'id') is not null then
      update public.routine_exercise_sets s4
         set position = v_pos,
             min_reps = (v_item->>'min_reps')::int,
             max_reps = (v_item->>'max_reps')::int,
             weight   = nullif(v_item->>'weight', '')::numeric,
             updated_at = now()
       where s4.id = (v_item->>'id')::uuid
         and s4.routine_exercise_id = p_routine_exercise_id
       returning s4.id into v_id;
      if v_id is null then raise exception 'set % not found', v_item->>'id'; end if;
    else
      insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, weight)
      values (p_routine_exercise_id, v_pos,
              (v_item->>'min_reps')::int,
              (v_item->>'max_reps')::int,
              nullif(v_item->>'weight', '')::numeric);
    end if;
  end loop;

  return query
    select s5.id, s5.position, s5.min_reps, s5.max_reps, s5.weight
      from public.routine_exercise_sets s5
     where s5.routine_exercise_id = p_routine_exercise_id
     order by s5.position;
end;
$$;

-- As in 20261030000000_baseline.sql (CREATE OR REPLACE keeps its owner and
-- grants).
create or replace function public.reorder_routine_exercises(p_routine_id uuid, p_ids uuid[])
returns void
language plpgsql
set search_path to 'public'
as $$
declare
  v_count int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;

  perform 1
    from public.routines r
    join public.splits s on s.id = r.split_id
   where r.id = p_routine_id and s.user_id = auth.uid() and r.archived_at is null
   for update of r;
  if not found then raise exception 'routine not found or not owned'; end if;

  select count(*) into v_count
    from public.routine_exercises where routine_id = p_routine_id;

  if coalesce(array_length(p_ids, 1), 0) <> v_count
     or (select count(distinct i) from unnest(p_ids) as i) <> v_count
     or exists (
       select 1 from unnest(p_ids) as i
        where not exists (
          select 1 from public.routine_exercises re
           where re.id = i and re.routine_id = p_routine_id
        )
     ) then
    raise exception 'ids must be exactly the exercises of the routine';
  end if;

  update public.routine_exercises
     set position = position + 1000000
   where routine_id = p_routine_id;

  update public.routine_exercises re
     set position = o.n
    from unnest(p_ids) with ordinality as o(id, n)
   where re.id = o.id;
end;
$$;

commit;
