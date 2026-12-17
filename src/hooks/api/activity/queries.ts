import { withStatus } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/types/database";

/** How many items the inbox shows, the newest first. */
const ACTIVITY_LIMIT = 50;

/** One item of the Activity inbox: someone updated a split the user can see. */
export type ActivityItem = {
  id: string;
  kind: "split_updated";
  actor_id: string;
  actor_user_name: string | null;
  actor_first_name: string | null;
  actor_last_name: string | null;
  actor_avatar_url: string | null;
  split_id: string;
  split_name: string;
  /** The routines that changed, still in the split; their names as they were then. */
  routine_ids: string[];
  routine_names: string[];
  created_at: string;
  read_at: string | null;
};

type GeneratedActivityRow = Database["public"]["Functions"]["get_activity"]["Returns"][number];

/**
 * A row of get_activity as it really comes: the generated type makes every
 * column of a TABLE(...) not null, but read_at is null while unread and the
 * author may have no name or avatar.
 */
type ActivityRow = Omit<
  GeneratedActivityRow,
  "actor_user_name" | "actor_first_name" | "actor_last_name" | "actor_avatar_url" | "read_at"
> & {
  actor_user_name: string | null;
  actor_first_name: string | null;
  actor_last_name: string | null;
  actor_avatar_url: string | null;
  read_at: string | null;
};

const toActivityItem = (row: ActivityRow): ActivityItem => ({
  id: row.id,
  // The only kind there is (the table's check).
  kind: "split_updated",
  actor_id: row.actor_id,
  actor_user_name: row.actor_user_name ?? null,
  actor_first_name: row.actor_first_name ?? null,
  actor_last_name: row.actor_last_name ?? null,
  actor_avatar_url: row.actor_avatar_url ?? null,
  split_id: row.split_id,
  split_name: row.split_name,
  routine_ids: row.routine_ids,
  routine_names: row.routine_names,
  created_at: row.created_at,
  read_at: row.read_at ?? null,
});

/**
 * Tells the owner's gymbros who can see the split that it changed. Returns how
 * many were told: 0 for a private split or without gymbros.
 */
export async function publishSplitUpdate(
  splitId: string,
  routineIds: string[]
): Promise<number> {
  const { data, error, status } = await supabase.rpc("publish_split_update", {
    p_split_id: splitId,
    p_routine_ids: routineIds,
  });
  // With its HTTP status, so a server failing for a moment is retried later.
  if (error) throw withStatus(error, status);
  return data;
}

export async function getActivity(): Promise<ActivityItem[]> {
  const { data, error } = await supabase.rpc("get_activity", { p_limit: ACTIVITY_LIMIT });
  if (error) throw error;
  return ((data ?? []) as ActivityRow[]).map(toActivityItem);
}

/**
 * The database only lets the user read their own items, and only those they
 * can still see (as get_activity).
 */
export async function countUnreadActivity(): Promise<number> {
  const { count, error } = await supabase
    .from("activity_items")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  if (error) throw error;
  return count ?? 0;
}

/** Marks those of the user's items read; returns how many were unread. */
export async function markActivityRead(ids: string[]): Promise<number> {
  const { data, error } = await supabase.rpc("mark_activity_read", { p_ids: ids });
  if (error) throw error;
  return data;
}
