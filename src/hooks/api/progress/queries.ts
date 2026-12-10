import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";

/** A set that was really done: marked as done and with at least one rep. */
export type ProgressSet = {
  /** Null when the set was logged without a weight (bodyweight work). */
  weight: number | null;
  reps: number;
  /**
   * When the set was checked, by the phone's clock; null for sets done before the
   * time was kept. Only used for the day of the workout (`workoutDay`).
   */
  completed_at?: string | null;
};

/** One exercise of one finished workout, with the sets that were done in it. */
export type ProgressSession = {
  workout_id: string;
  routine_id: string | null;
  started_at: string;
  finished_at: string;
  gymbro_exercise_id: string;
  name: string;
  muscle_group: string | null;
  sets: ProgressSet[];
};

/**
 * Every finished exercise of the signed-in user, oldest first. Everything the
 * Progress dashboard shows is computed from these rows.
 */
export async function getProgressSessions(
  language: Language = "es"
): Promise<ProgressSession[]> {
  const { data, error } = await supabase.rpc("get_progress_sessions", {
    p_language: language,
  });
  if (error) throw error;
  // The generated types call every column of a TABLE result non-null and `sets` plain Json.
  return (data ?? []) as ProgressSession[];
}
