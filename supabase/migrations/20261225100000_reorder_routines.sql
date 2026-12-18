-- Split edit mode on Routines: the owner drags the routines of a split into a
-- new order.
--
-- reorder_routines(split, ids) (SECURITY INVOKER: everything it touches is the
-- caller's own split and routines, which the "Owners manage routines" policy
-- already lets them update, archived ones included; it checks the owner itself
-- too, to refuse with a clear message) only for the owner of a split that is
-- not archived (otherwise "split not found or not owned", and nothing
-- changes; anon cannot call it). p_ids must be exactly the split's active
-- routines, each once (otherwise "ids must be exactly the active routines of
-- the split", and nothing changes): they take places 1..n in that order. The
-- archived routines, which get_routines never returns but UNIQUE (split_id,
-- position) still counts, keep their relative order after them (n+1...).
-- Every routine moves out of the way first (+1000000) and back, as
-- reorder_routine_exercises and duplicate_routine do, so the unique key never
-- sees two at once. A position is not content: content_changed_at does not
-- change (its triggers only watch exercises and sets), so no copy of these
-- routines is offered an update.
--
-- Lock order, as duplicate_routine and move_routine_to_split: the split first
-- (one change of its routines' places at a time), then its routines (by id).
-- Undo: supabase/rollbacks/20261225_undo_reorder_routines.sql.

create function public.reorder_routines(p_split_id uuid, p_ids uuid[])
returns void
language plpgsql
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_count int;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  perform 1 from public.splits s
   where s.id = p_split_id and s.user_id = v_uid and s.archived_at is null
     for update;
  if not found then raise exception 'split not found or not owned'; end if;

  perform 1 from public.routines r
   where r.split_id = p_split_id
   order by r.id
     for update;

  select count(*) into v_count
    from public.routines r
   where r.split_id = p_split_id and r.archived_at is null;

  if coalesce(array_length(p_ids, 1), 0) <> v_count
     or (select count(distinct i) from unnest(p_ids) as i) <> v_count
     or exists (
       select 1 from unnest(p_ids) as i
        where not exists (
          select 1 from public.routines r
           where r.id = i and r.split_id = p_split_id and r.archived_at is null
        )
     ) then
    raise exception 'ids must be exactly the active routines of the split';
  end if;

  update public.routines r
     set position = r.position + 1000000
   where r.split_id = p_split_id;

  update public.routines r
     set position = o.n
    from unnest(p_ids) with ordinality as o (id, n)
   where r.id = o.id;

  update public.routines r
     set position = v_count + a.n
    from (
      select r2.id, row_number() over (order by r2.position, r2.created_at, r2.id) as n
        from public.routines r2
       where r2.split_id = p_split_id and r2.archived_at is not null
    ) as a
   where r.id = a.id;
end;
$$;

revoke all on function public.reorder_routines(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_routines(uuid, uuid[]) to authenticated, service_role;
