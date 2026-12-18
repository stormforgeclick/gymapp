-- "Duplicar rutina": from the routine's edit sheet, the owner makes a copy of
-- one of their routines in the same split.
--
-- duplicate_routine(routine, name) (SECURITY DEFINER, like update_routine_copy:
-- it locks the routine's rows and moves the split's later routines, including
-- archived ones a user never sees; it checks the owner itself) only for the
-- owner of a routine that is not archived, in a split that is not archived
-- (otherwise "routine not found or not owned", and nothing changes). It inserts
-- an independent copy: no source_routine_id, so it is not a copy for
-- get_routine_copy_update ("Actualizar mi copia" never shows on it), unlike
-- import_routine and duplicate_split, which set it. The copy has everything:
-- its color (privacy is 'private', as for every new routine: the column is
-- deprecated, the split decides who sees it), its exercises (same gymbro exercise, position and notes) and every
-- set (position, reps, RIR and weight). It lands right after the original
-- (position + 1); every routine of the split after it, archived ones too
-- (UNIQUE (split_id, position) counts them), moves one place down. The name is
-- the one the app sends, trimmed: it builds "{name} (copia)" / "{name} (copy)"
-- in the user's language. Without one (null or blank) it is
-- "{name} (copia)", the app's default language. Routine names have no length
-- limit, so the suffix always fits. Returns the new routine's id, name, color
-- and split (to open it and report the edit of its split).
--
-- The new routine's content_changed_at is the insert's now() (the content
-- triggers of 20261223100000 then see the same now() and leave it); with no
-- source, source_synced_at stays null.
--
-- Lock order, as every edit of a routine (see 20261223100000): the original's
-- exercises, then their sets (shared: they are only read, but must not change
-- halfway through the copy), then the split it is in (one change of its
-- routines' places at a time, as import_routine and move_routine_to_split do),
-- then the original itself (shared, until the copy commits: no other session
-- can archive it, as delete_routine does, or move it to another split, as
-- move_routine_to_split does, meanwhile), and only then the routines that
-- move. Once both are locked it is read again: if it was archived, or moved
-- out of the locked split, before its lock, it is refused like a routine that
-- is not there ("routine not found or not owned", nothing changes; the app
-- says it could not duplicate). The split goes before the routine, like
-- move_routine_to_split (target split, then the routine): with the routine
-- first, two copies in the same split would wait on each other (each holding
-- its original, the one holding the split shifting the other's).
-- Splits are locked only if the caller owns them.
-- Undo: supabase/rollbacks/20261224_undo_duplicate_routine.sql.

create function public.duplicate_routine(p_routine_id uuid, p_name text default null)
returns table (id uuid, name text, color text, split_id uuid)
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_src public.routines%rowtype;
  v_split uuid;
  v_name text;
  v_new uuid;
  v_src_ids uuid[];
  v_new_ids uuid[];
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  -- The caller's routine, not archived, in a split of theirs not archived.
  perform 1
    from public.routines r
    join public.splits s on s.id = r.split_id
   where r.id = p_routine_id and s.user_id = v_uid
     and r.archived_at is null and s.archived_at is null;
  if not found then raise exception 'routine not found or not owned'; end if;

  perform 1 from public.routine_exercises re
   where re.routine_id = p_routine_id
   order by re.id
     for share;
  perform 1 from public.routine_exercise_sets rs
    join public.routine_exercises re on re.id = rs.routine_exercise_id
   where re.routine_id = p_routine_id
   order by rs.id
     for share of rs;
  select s.id into v_split
    from public.splits s
    join public.routines r on r.split_id = s.id
   where r.id = p_routine_id and s.user_id = v_uid
     for update of s;
  if not found then raise exception 'routine not found or not owned'; end if;

  -- The original, locked and read again: it may have been archived or moved
  -- since the first check. It must still be in the split locked above.
  select r.* into v_src
    from public.routines r
    join public.splits s on s.id = r.split_id
   where r.id = p_routine_id and r.split_id = v_split and s.user_id = v_uid
     and r.archived_at is null and s.archived_at is null
     for share of r;
  if not found then raise exception 'routine not found or not owned'; end if;

  v_name := coalesce(nullif(btrim(p_name), ''), v_src.name || ' (copia)');

  -- Make room right after it: the later routines move out of the way and back
  -- one place down, so UNIQUE (split_id, position) never sees two at once.
  update public.routines r
     set position = r.position + 1000000
   where r.split_id = v_src.split_id and r.position > v_src.position;
  update public.routines r
     set position = r.position - 1000000 + 1
   where r.split_id = v_src.split_id and r.position > 1000000;

  insert into public.routines (split_id, position, name, color, privacy)
  values (v_src.split_id, v_src.position + 1, v_name, v_src.color, 'private')
  returning routines.id into v_new;

  -- Each exercise of the original gets the id of its copy, then the exercises
  -- and their sets are copied.
  select coalesce(array_agg(re.id order by re.position), '{}'),
         coalesce(array_agg(gen_random_uuid() order by re.position), '{}')
    into v_src_ids, v_new_ids
    from public.routine_exercises re
   where re.routine_id = v_src.id;

  insert into public.routine_exercises (id, routine_id, gymbro_exercise_id, position, notes)
  select m.new_id, v_new, re.gymbro_exercise_id, re.position, re.notes
    from unnest(v_src_ids, v_new_ids) as m (src_id, new_id)
    join public.routine_exercises re on re.id = m.src_id
   order by re.position;

  insert into public.routine_exercise_sets (routine_exercise_id, position, min_reps, max_reps, rir, weight)
  select m.new_id, ss.position, ss.min_reps, ss.max_reps, ss.rir, ss.weight
    from unnest(v_src_ids, v_new_ids) as m (src_id, new_id)
    join public.routine_exercise_sets ss on ss.routine_exercise_id = m.src_id
   order by m.new_id, ss.position;

  return query select v_new, v_name, v_src.color, v_src.split_id;
end;
$$;

revoke all on function public.duplicate_routine(uuid, text) from public, anon;
grant execute on function public.duplicate_routine(uuid, text) to authenticated, service_role;
