-- replace_routine_exercise_sets saved the sets in order and only deleted the
-- ones left out at the end, so a set placed at a position still held by another
-- row broke UNIQUE (routine_exercise_id, position). That happened when:
--   - the set editor saved on its own and sent a set it had already saved
--     without its id (it never learned it), e.g. adding a second set;
--   - a set other than the last one was removed, or two sets were swapped.
--
-- Now, before placing anything, it checks every id it was sent, deletes the
-- sets left out and moves the rest out of the way (as reorder_routine_exercises
-- does), so the sets end up exactly as sent. Same signature, checks and result.
-- It also locks the exercise first, so two saves of it run one after the other,
-- and refuses an id sent twice, which would leave a gap in the positions.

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
