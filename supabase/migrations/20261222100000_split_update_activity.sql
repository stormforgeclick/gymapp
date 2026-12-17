-- "Editando · Finalizar": when the owner of a split finishes editing it, their
-- gymbros who can see that split get an item in their Activity inbox (the bell
-- on Home): "@author updated their split {name} · {routines} · {time} ago".
--
-- activity_items: one row per recipient. kind is only 'split_updated' for now.
-- The split name and the names of the routines that changed are a snapshot,
-- taken when it is published, so the inbox reads well without reaching into
-- someone else's split. read_at is null while unread.
--   - An item shows only while its recipient can still see the split: still a
--     gymbro of its author (private.is_gymbro: not unfriended or blocked) and
--     the split visible to them (private.can_view_split: not archived, profile
--     and split shared with them). Otherwise it stays hidden (not deleted) from
--     the table, get_activity and the unread count, so an old item never shows
--     the author's current profile or the split's name to someone who lost
--     access, and comes back if access does.
--   - Each person reads only their own items (RLS) and can only set read_at,
--     never back to null (column grant + policy). Nobody inserts or deletes
--     them directly: only publish_split_update writes them.
--   - Deleting an account (as recipient or author) or a split deletes its items
--     (ON DELETE CASCADE).
--   - At most one unread item per recipient, author and split (unique partial
--     index): publishing again while it is unread merges into it.
--
-- publish_split_update(split, routines) (SECURITY DEFINER: it writes rows for
-- other people) only for the split's owner. It tells every accepted gymbro of
-- the owner who can see the split (private.can_view_split, so a private split
-- or a private profile tells nobody), each once, and returns how many were told. Of the
-- routines given, it keeps those of this split that are not archived, in the
-- split's order. An unread item of the same author and split gets this
-- publish's routines first, then the earlier ones not repeated, the current
-- split name and the time bumped.
-- get_activity(limit) (SECURITY DEFINER: it reads the authors' names) lists the
-- caller's items they can still see, the newest first; limit null = 50, kept
-- between 1 and 200. mark_activity_read(ids) (SECURITY INVOKER, RLS decides)
-- marks the caller's visible unread items of those ids as read; returns how many.
-- Undo: supabase/rollbacks/20261222_undo_split_update_activity.sql.

create table public.activity_items (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.custom_users (id) on delete cascade,
  actor_id uuid not null references public.custom_users (id) on delete cascade,
  kind text not null default 'split_updated'
    constraint activity_items_kind_check check (kind in ('split_updated')),
  split_id uuid not null references public.splits (id) on delete cascade,
  split_name text not null,
  routine_ids uuid[] not null default '{}',
  routine_names text[] not null default '{}',
  created_at timestamptz not null default now(),
  read_at timestamptz,
  constraint activity_items_not_self check (recipient_id <> actor_id)
);

-- The inbox and its unread count; also the index of recipient_id.
create index activity_items_recipient_created_idx
  on public.activity_items (recipient_id, created_at desc);
create index activity_items_actor_id_idx on public.activity_items (actor_id);
create index activity_items_split_id_idx on public.activity_items (split_id);
create unique index activity_items_unread_unique_idx
  on public.activity_items (recipient_id, actor_id, split_id)
  where read_at is null;

alter table public.activity_items enable row level security;

create policy "Recipients view their activity" on public.activity_items
  for select to authenticated
  using (recipient_id = (select auth.uid())
         and private.is_gymbro(actor_id, recipient_id)
         and private.can_view_split(split_id, recipient_id));

create policy "Recipients mark their activity read" on public.activity_items
  for update to authenticated
  using (recipient_id = (select auth.uid())
         and private.is_gymbro(actor_id, recipient_id)
         and private.can_view_split(split_id, recipient_id))
  with check (recipient_id = (select auth.uid()) and read_at is not null);

revoke all on table public.activity_items from public, anon, authenticated;
grant select on table public.activity_items to authenticated;
grant update (read_at) on table public.activity_items to authenticated;
grant all on table public.activity_items to service_role;

create function public.publish_split_update(p_split_id uuid, p_routine_ids uuid[])
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_uid uuid := auth.uid();
  v_split_name text;
  v_ids uuid[];
  v_names text[];
  v_told integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select s.name into v_split_name
    from public.splits s
   where s.id = p_split_id and s.user_id = v_uid;
  if not found then raise exception 'split not found'; end if;

  select coalesce(array_agg(r.id order by r.position, r.id), '{}'),
         coalesce(array_agg(r.name order by r.position, r.id), '{}')
    into v_ids, v_names
    from public.routines r
   where r.split_id = p_split_id
     and r.archived_at is null
     and r.id = any (coalesce(p_routine_ids, '{}'));

  with gymbros as (
    -- distinct: ON CONFLICT DO UPDATE can't touch the same row twice.
    select distinct case when f.requester_id = v_uid then f.addressee_id else f.requester_id end as id
      from public.friendships f
     where f.status = 'accepted'
       and v_uid in (f.requester_id, f.addressee_id)
  ), told as (
    insert into public.activity_items as a
      (recipient_id, actor_id, kind, split_id, split_name, routine_ids, routine_names)
    select g.id, v_uid, 'split_updated', p_split_id, v_split_name, v_ids, v_names
      from gymbros g
     where private.can_view_split(p_split_id, g.id)
    on conflict (recipient_id, actor_id, split_id) where read_at is null
    do update set
      split_name = excluded.split_name,
      routine_ids = excluded.routine_ids || array(
        select u.id from unnest(a.routine_ids, a.routine_names) with ordinality u (id, name, n)
         where u.id <> all (excluded.routine_ids) order by u.n),
      routine_names = excluded.routine_names || array(
        select u.name from unnest(a.routine_ids, a.routine_names) with ordinality u (id, name, n)
         where u.id <> all (excluded.routine_ids) order by u.n),
      created_at = now()
    returning 1
  )
  select count(*) into v_told from told;

  return v_told;
end;
$$;

revoke all on function public.publish_split_update(uuid, uuid[]) from public, anon;
grant execute on function public.publish_split_update(uuid, uuid[]) to authenticated, service_role;

create function public.get_activity(p_limit integer default 50)
returns table (
  id uuid,
  kind text,
  actor_id uuid,
  actor_user_name text,
  actor_first_name text,
  actor_last_name text,
  actor_avatar_url text,
  split_id uuid,
  split_name text,
  routine_ids uuid[],
  routine_names text[],
  created_at timestamptz,
  read_at timestamptz
)
language sql
stable
security definer
set search_path to ''
as $$
  select a.id, a.kind, a.actor_id, u.user_name, u.first_name, u.last_name, u.avatar_url,
         a.split_id, a.split_name, a.routine_ids, a.routine_names, a.created_at, a.read_at
    from public.activity_items a
    join public.custom_users u on u.id = a.actor_id
   where a.recipient_id = auth.uid()
     and private.is_gymbro(a.actor_id, a.recipient_id)
     and private.can_view_split(a.split_id, a.recipient_id)
   order by a.created_at desc, a.id
   limit least(greatest(coalesce(p_limit, 50), 1), 200);
$$;

revoke all on function public.get_activity(integer) from public, anon;
grant execute on function public.get_activity(integer) to authenticated, service_role;

create function public.mark_activity_read(p_ids uuid[])
returns integer
language sql
security invoker
set search_path to ''
as $$
  with marked as (
    update public.activity_items
       set read_at = now()
     where id = any (coalesce(p_ids, '{}'))
       and recipient_id = auth.uid()
       and read_at is null
    returning 1
  )
  select count(*)::integer from marked;
$$;

revoke all on function public.mark_activity_read(uuid[]) from public, anon;
grant execute on function public.mark_activity_read(uuid[]) to authenticated, service_role;
