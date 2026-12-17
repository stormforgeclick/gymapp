-- "Actualizar mi copia": the owner of a copy of a routine can bring it up to
-- date with the routine it was copied from.
--
-- routines.content_changed_at: when the routine's content (its exercises, their
-- order, their notes and their sets) last changed. Kept by the database: every
-- insert, delete or change of those columns in routine_exercises and
-- routine_exercise_sets moves it to now() (private.touch_routine_content), once
-- per routine and transaction, and always forward: past the time another
-- transaction left, even one that began later and committed first (so a copy
-- synced to that later time still learns of this change). An
-- update that writes the same values is not a change, and neither is
-- replace_routine_exercise_sets saving the same sets again (redefined here: it
-- then writes nothing). The routine's own name, color, position or archiving
-- are not content.
-- routines.source_synced_at: on a copy (source_routine_id set), the source's
-- content_changed_at the copy was last synced to. Set when the copy is created
-- (import_routine, clone_split_for_user, duplicate_split: any insert with a
-- source) and when its source changes (null once the source is deleted), by
-- private.set_routine_source_synced_at, and by update_routine_copy. Only a
-- source the copy's owner can view (private.can_view_routine) gives its time:
-- for any other (a trainer's split copied while the assignment is still
-- pending, or any routine id a user sets on their own routine) it is the
-- moment of the change, so its owner never learns when a routine they cannot
-- view last changed, and no update shows until the source changes again.
-- Existing rows: every routine starts at the migration's time and every copy is
-- synced to its source's time (the same for all: nothing to learn), so no copy
-- shows a false update. Works on empty tables too.
--
-- get_routine_copy_update(routine) (SECURITY DEFINER: it reads the source and
-- its author) returns one row when the caller's copy (not archived) has an
-- update: its source still exists, is still visible to the caller
-- (private.can_view_routine, the same rule as copying it) and its content
-- changed after the copy's synced time. With the source's id and time (what
-- update_routine_copy expects, exactly as read: the same instant cut to
-- milliseconds is another version) and the author (the source split's owner;
-- the caller for a copy of their own routine). Otherwise no row. A routine
-- pointing at itself is no copy: it never has an update.
--
-- update_routine_copy(routine, expected source time) (SECURITY DEFINER: it reads
-- the source) only for the copy's owner. The copy's exercises and sets become
-- exactly the source's, in place, so workout history keeps its links
-- (workout_exercises.routine_exercise_id and workouts.routine_id are ON DELETE
-- SET NULL): an exercise of the copy that matches one of the source (the same
-- gymbro exercise, the n-th of the copy with the n-th of the source, by
-- position) is kept and takes the source's position, notes and sets; source
-- exercises with no match are added; the copy's exercises left over are
-- removed. Like a copy of someone else's routine, the notes and RIR stay out
-- (null); a copy of your own keeps them. The copy keeps its name and color.
-- The expected time is the source's content_changed_at the app saw: if the
-- source changed since, it is refused with PT409 (HTTP 409, like
-- move_finished_workout) and nothing changes; if the copy is already synced to
-- it, nothing changes (a repeated call is harmless). A routine pointing at
-- itself is refused like a source that is gone (updating it from itself would
-- remove its sets). The history of a finished workout keeps its data: only its
-- link to a removed exercise goes null (prevent_finished_workout_exercise_changes
-- lets that cascade through).
--
-- Lock order: every edit of a routine locks (or changes) its exercises, then
-- their sets, and only then the routine, whose content trigger updates it.
-- update_routine_copy and reorder_routine_exercises (redefined here, it locked
-- the routine first) take them in that same order, so an edit of the routine at
-- the same time waits instead of deadlocking.
-- Undo: supabase/rollbacks/20261223_undo_routine_copy_sync.sql.

alter table public.routines
  add column content_changed_at timestamptz not null default now(),
  add column source_synced_at timestamptz;

-- Backfill without moving updated_at.
alter table public.routines disable trigger routines_set_updated_at;
update public.routines c
   set source_synced_at = s.content_changed_at
  from public.routines s
 where s.id = c.source_routine_id;
alter table public.routines enable trigger routines_set_updated_at;

-- Content time ----------------------------------------------------------------

create function private.touch_routine_content(p_routine_id uuid)
returns void
language sql
security definer
set search_path to ''
as $$
  -- Usually once per routine and transaction (now() does not move within one),
  -- and always forward: if another transaction that began later left a later
  -- time, just past it. In that case every touch in this transaction moves it
  -- one more microsecond (one extra routines row version per touched row). Waiting for that transaction's lock and then writing keeps
  -- the routine locked until this one ends, so update_routine_copy cannot sync
  -- a copy to a time that misses this change.
  update public.routines
     set content_changed_at = greatest(now(), content_changed_at + interval '1 microsecond')
   where id = p_routine_id
     and content_changed_at is distinct from now();
$$;

create function private.routine_exercises_touch_content()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.touch_routine_content(old.routine_id);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and (tg_op = 'INSERT' or new.routine_id <> old.routine_id) then
    perform private.touch_routine_content(new.routine_id);
  end if;
  return null;
end;
$$;

create trigger routine_exercises_touch_content
  after insert or delete
  on public.routine_exercises
  for each row execute function private.routine_exercises_touch_content();

-- Writing the same values is no change.
create trigger routine_exercises_touch_content_on_update
  after update of routine_id, gymbro_exercise_id, position, notes
  on public.routine_exercises
  for each row
  when ((old.routine_id, old.gymbro_exercise_id, old.position, old.notes)
        is distinct from (new.routine_id, new.gymbro_exercise_id, new.position, new.notes))
  execute function private.routine_exercises_touch_content();

create function private.routine_exercise_sets_touch_content()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- A set deleted along with its exercise finds no exercise: the exercise's own
  -- delete already counted.
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.touch_routine_content(re.routine_id)
       from public.routine_exercises re
      where re.id = old.routine_exercise_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.routine_exercise_id <> old.routine_exercise_id) then
    perform private.touch_routine_content(re.routine_id)
       from public.routine_exercises re
      where re.id = new.routine_exercise_id;
  end if;
  return null;
end;
$$;

create trigger routine_exercise_sets_touch_content
  after insert or delete
  on public.routine_exercise_sets
  for each row execute function private.routine_exercise_sets_touch_content();

-- Writing the same values is no change.
create trigger routine_exercise_sets_touch_content_on_update
  after update of routine_exercise_id, position, min_reps, max_reps, rir, weight
  on public.routine_exercise_sets
  for each row
  when ((old.routine_exercise_id, old.position, old.min_reps, old.max_reps, old.rir, old.weight)
        is distinct from (new.routine_exercise_id, new.position, new.min_reps, new.max_reps, new.rir, new.weight))
  execute function private.routine_exercise_sets_touch_content();

-- replace_routine_exercise_sets (as of 20261209100000) moves every set out of
-- the way and back, so saving the same sets again would count as a change.
-- Now, when the sets sent are exactly the ones stored (each with its id, in its
-- place, with the same reps and weight), it writes nothing and returns them.
-- Anything else runs as before. Same signature, checks and result.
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

  -- The same sets as stored: nothing to write, so the routine's content does
  -- not change.
  if jsonb_array_length(p_sets) = (select count(*) from public.routine_exercise_sets s0
                                    where s0.routine_exercise_id = p_routine_exercise_id)
     and not exists (
       select 1
         from jsonb_array_elements(p_sets) with ordinality as e0 (item, n)
         left join public.routine_exercise_sets s0
           on s0.routine_exercise_id = p_routine_exercise_id
          and s0.id = (e0.item->>'id')::uuid
        where s0.id is null
           or s0.position <> e0.n
           or s0.min_reps is distinct from (e0.item->>'min_reps')::int
           or s0.max_reps is distinct from (e0.item->>'max_reps')::int
           or s0.weight is distinct from nullif(e0.item->>'weight', '')::numeric)
  then
    return query
      select s5.id, s5.position, s5.min_reps, s5.max_reps, s5.weight
        from public.routine_exercise_sets s5
       where s5.routine_exercise_id = p_routine_exercise_id
       order by s5.position;
    return;
  end if;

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

-- Synced time of a copy ---------------------------------------------------------

create function private.set_routine_source_synced_at()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if tg_op = 'INSERT' or new.source_routine_id is distinct from old.source_routine_id then
    if new.source_routine_id is null then
      new.source_synced_at := null;
    elsif private.can_view_routine(new.source_routine_id,
                                   (select sp.user_id from public.splits sp where sp.id = new.split_id)) then
      new.source_synced_at := (select s.content_changed_at
                                 from public.routines s
                                where s.id = new.source_routine_id);
    else
      -- Not the owner's to know when it changed: synced as of now, so no
      -- update shows until it changes again (and only if they can view it).
      new.source_synced_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger routines_set_source_synced_at
  before insert or update of source_routine_id
  on public.routines
  for each row execute function private.set_routine_source_synced_at();

revoke all on function private.touch_routine_content(uuid) from public, anon, authenticated;
revoke all on function private.routine_exercises_touch_content() from public, anon, authenticated;
revoke all on function private.routine_exercise_sets_touch_content() from public, anon, authenticated;
revoke all on function private.set_routine_source_synced_at() from public, anon, authenticated;

-- Has the copy an update? -------------------------------------------------------

create function public.get_routine_copy_update(p_routine_id uuid)
returns table (
  source_routine_id uuid,
  source_changed_at timestamptz,
  author_id uuid,
  author_user_name text,
  author_first_name text,
  author_last_name text
)
language sql
stable
security definer
set search_path to ''
as $$
  select src.id, src.content_changed_at, u.id, u.user_name, u.first_name, u.last_name
    from public.routines copy
    join public.splits cs on cs.id = copy.split_id
    join public.routines src on src.id = copy.source_routine_id
    join public.splits s on s.id = src.split_id
    join public.custom_users u on u.id = s.user_id
   where copy.id = p_routine_id
     and auth.uid() is not null
     and cs.user_id = auth.uid()
     and copy.archived_at is null
     and src.id <> copy.id
     and private.can_view_routine(src.id, auth.uid())
     and src.content_changed_at > coalesce(copy.source_synced_at, '-infinity'::timestamptz);
$$;

revoke all on function public.get_routine_copy_update(uuid) from public, anon;
grant execute on function public.get_routine_copy_update(uuid) to authenticated, service_role;

-- Update the copy ---------------------------------------------------------------

create function public.update_routine_copy(p_routine_id uuid, p_expected_source_changed_at timestamptz)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_copy public.routines%rowtype;
  v_src public.routines%rowtype;
  v_is_own boolean;
  v_keep_copy uuid[];
  v_keep_src uuid[];
  v_exercise public.routine_exercises%rowtype;
  v_new_exercise uuid;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_expected_source_changed_at is null then
    raise exception 'expected source time required';
  end if;

  -- The caller's copy.
  perform 1
    from public.routines r
    join public.splits s on s.id = r.split_id
   where r.id = p_routine_id and s.user_id = v_uid and r.archived_at is null;
  if not found then raise exception 'routine not found or not owned'; end if;

  -- Locked until the update is done, in the order every edit takes them: its
  -- exercises, their sets, then the routine (see the top of this file).
  perform 1 from public.routine_exercises re
   where re.routine_id = p_routine_id
   order by re.id
     for update;
  perform 1 from public.routine_exercise_sets rs
    join public.routine_exercises re on re.id = rs.routine_exercise_id
   where re.routine_id = p_routine_id
   order by rs.id
     for update of rs;
  select r.* into v_copy
    from public.routines r
    join public.splits s on s.id = r.split_id
   where r.id = p_routine_id and s.user_id = v_uid and r.archived_at is null
     for update of r;
  if not found then raise exception 'routine not found or not owned'; end if;

  -- The source, kept from changing until the copy is done. Not the copy
  -- itself: updating it from itself would delete its sets and copy none.
  select r.* into v_src
    from public.routines r
   where r.id = v_copy.source_routine_id
     and r.id <> v_copy.id
     for share;
  if not found or not private.can_view_routine(v_src.id, v_uid) then
    raise exception 'source routine not found or unavailable';
  end if;

  -- PT409: PostgREST answers it as HTTP 409 Conflict.
  if v_src.content_changed_at <> p_expected_source_changed_at then
    raise exception 'source routine changed again'
      using errcode = 'PT409',
            hint = 'Read the routine again: its source changed after the expected moment.';
  end if;

  -- Already synced to it: nothing to do.
  if v_copy.source_synced_at = v_src.content_changed_at then return; end if;

  -- Only a copy of your own routine keeps the notes and RIR.
  select s.user_id = v_uid into v_is_own from public.splits s where s.id = v_src.split_id;

  -- The n-th exercise of a gymbro exercise in the copy matches the n-th in the source.
  with c as (
    select re.id, re.gymbro_exercise_id,
           row_number() over (partition by re.gymbro_exercise_id order by re.position, re.id) as n
      from public.routine_exercises re where re.routine_id = v_copy.id
  ), s as (
    select re.id, re.gymbro_exercise_id,
           row_number() over (partition by re.gymbro_exercise_id order by re.position, re.id) as n
      from public.routine_exercises re where re.routine_id = v_src.id
  )
  select coalesce(array_agg(c.id), '{}'), coalesce(array_agg(s.id), '{}')
    into v_keep_copy, v_keep_src
    from c join s on s.gymbro_exercise_id = c.gymbro_exercise_id and s.n = c.n;

  -- The copy's exercises left over go (their sets with them).
  delete from public.routine_exercises re
   where re.routine_id = v_copy.id and re.id <> all (v_keep_copy);

  -- The kept ones take the source's place, notes and sets.
  update public.routine_exercises re
     set position = re.position + 1000000
   where re.routine_id = v_copy.id;

  update public.routine_exercises re
     set position = src.position,
         notes = case when v_is_own then src.notes end
    from unnest(v_keep_copy, v_keep_src) as m (copy_id, src_id)
    join public.routine_exercises src on src.id = m.src_id
   where re.id = m.copy_id;

  delete from public.routine_exercise_sets s
   where s.routine_exercise_id = any (v_keep_copy);

  insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, rir, weight)
  select m.copy_id, ss.position, ss.min_reps, ss.max_reps,
         case when v_is_own then ss.rir end, ss.weight
    from unnest(v_keep_copy, v_keep_src) as m (copy_id, src_id)
    join public.routine_exercise_sets ss on ss.routine_exercise_id = m.src_id;

  -- The source's exercises with no match are added.
  for v_exercise in
    select * from public.routine_exercises re
     where re.routine_id = v_src.id and re.id <> all (v_keep_src)
     order by re.position
  loop
    insert into public.routine_exercises (routine_id, gymbro_exercise_id, position, notes)
    values (v_copy.id, v_exercise.gymbro_exercise_id, v_exercise.position,
            case when v_is_own then v_exercise.notes end)
    returning id into v_new_exercise;

    insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, rir, weight)
    select v_new_exercise, ss.position, ss.min_reps, ss.max_reps,
           case when v_is_own then ss.rir end, ss.weight
      from public.routine_exercise_sets ss
     where ss.routine_exercise_id = v_exercise.id;
  end loop;

  update public.routines
     set source_synced_at = v_src.content_changed_at
   where id = v_copy.id;
end;
$$;

revoke all on function public.update_routine_copy(uuid, timestamptz) from public, anon;
grant execute on function public.update_routine_copy(uuid, timestamptz) to authenticated, service_role;

-- Reorder -----------------------------------------------------------------------

-- reorder_routine_exercises (as of the baseline) locked the routine and then
-- moved its exercises: the opposite order to an edit of an exercise or its
-- sets, whose content trigger now updates the routine after it. Now it checks
-- the owner, locks the exercises and then the routine. Same signature, checks
-- and result (CREATE OR REPLACE keeps its owner and grants).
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
   where r.id = p_routine_id and s.user_id = auth.uid() and r.archived_at is null;
  if not found then raise exception 'routine not found or not owned'; end if;

  perform 1 from public.routine_exercises re
   where re.routine_id = p_routine_id
   order by re.id
     for update;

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
