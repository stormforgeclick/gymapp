import { withStatus } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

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
  // Generated types make every column of a TABLE(...) not null; some are.
  return (data ?? []) as ActivityItem[];
}

/** The database only lets the user read their own items. */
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
