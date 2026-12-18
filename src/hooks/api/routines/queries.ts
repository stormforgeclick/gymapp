import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";

export type Routine = {
  id: string;
  name: string;
  color: string;
  quantity: number;
  tags: string[];
  split_id: string;
};

/** Without `splitId` the routine goes into the active split. */
export type CreateRoutineInput = {
  name: string;
  color: string;
  splitId?: string;
};
export type UpdateRoutineInput = { id: string; name: string; color: string };

export async function getRoutines(language: Language = "es"): Promise<Routine[]> {
  const { data, error } = await supabase.rpc("get_routines", { p_language: language });
  if (error) throw error;
  return data ?? [];
}

export async function createRoutine(input: CreateRoutineInput): Promise<Routine> {
  const { data, error } = await supabase.rpc("create_routine", {
    p_name: input.name,
    p_color: input.color,
    p_split_id: input.splitId,
  });
  if (error) throw error;
  return data[0];
}

export async function updateRoutine(input: UpdateRoutineInput): Promise<Routine> {
  const { data, error } = await supabase.rpc("update_routine", {
    p_id: input.id,
    p_name: input.name,
    p_color: input.color,
  });
  if (error) throw error;
  return data[0];
}

/**
 * A copy's routine has an update: its source changed after the copy was last
 * synced, and the user can still see it. `author_*` is who owns the source
 * (the user themselves for a copy of their own routine).
 */
export type RoutineCopyUpdate = {
  source_routine_id: string;
  /**
   * The source's version, sent back as is to update the copy to exactly it.
   * Kept as the string: it has microseconds, which a Date would lose (PT409).
   */
  source_changed_at: string;
  author_id: string;
  author_user_name: string | null;
  author_first_name: string | null;
  author_last_name: string | null;
};

export type UpdateRoutineCopyInput = { routineId: string; expectedSourceChangedAt: string };

/** The update of the user's copy, or null when it has none (or isn't a copy). */
export async function getRoutineCopyUpdate(
  routineId: string
): Promise<RoutineCopyUpdate | null> {
  const { data, error } = await supabase.rpc("get_routine_copy_update", {
    p_routine_id: routineId,
  });
  if (error) throw error;
  return (data ?? [])[0] ?? null;
}

/**
 * Makes the copy's exercises and sets exactly its source's, as of the version
 * the app saw. Refused with PT409 (`isCopySourceChanged`) if the source changed again.
 */
export async function updateRoutineCopy(input: UpdateRoutineCopyInput): Promise<void> {
  const { error } = await supabase.rpc("update_routine_copy", {
    p_routine_id: input.routineId,
    p_expected_source_changed_at: input.expectedSourceChangedAt,
  });
  if (error) throw error;
}

/** update_routine_copy refused: the source changed after the version the app saw. */
export function isCopySourceChanged(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === "PT409";
}

/** The routine to copy and the copy's name, already in the user's language. */
export type DuplicateRoutineInput = { id: string; name: string };
export type DuplicatedRoutine = Pick<Routine, "id" | "name" | "color" | "split_id">;

/**
 * An independent copy of the user's routine (exercises, sets, weights, RIR and
 * notes), right after it in the same split. Not linked to the original, so it
 * never offers "Actualizar mi copia".
 */
export async function duplicateRoutine(input: DuplicateRoutineInput): Promise<DuplicatedRoutine> {
  const { data, error } = await supabase.rpc("duplicate_routine", {
    p_routine_id: input.id,
    p_name: input.name,
  });
  if (error) throw error;
  return data[0];
}

/**
 * Saves a new order for the split's routines: `ids` must be exactly its active
 * routines (reorder_routines refuses anything else, changing nothing).
 */
export async function reorderRoutines(splitId: string, ids: string[]): Promise<void> {
  const { error } = await supabase.rpc("reorder_routines", {
    p_split_id: splitId,
    p_ids: ids,
  });
  if (error) throw error;
}

export async function deleteRoutine(id: string): Promise<string> {
  const { data, error } = await supabase.rpc("delete_routine", { p_id: id });
  if (error) throw error;
  return data as string;
}
