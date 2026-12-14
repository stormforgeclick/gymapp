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
  /**
   * When each checked set of the whole workout was checked, with or without
   * reps, oldest first (the same list on every row of the workout). Only used
   * for the day of the workout (`workoutDay`). Missing from a database before
   * 20261217100000_review_details: the times of `sets` are used then.
   */
  checked_times?: string[] | null;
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

/** A secondary muscle of an exercise, by its English catalog name, and what one set gives it. */
export type SecondaryMuscle = { muscle: string; weight: number };

/**
 * The muscles of one catalog exercise, by their English names, as the view
 * `exercise_muscles` returns them: its primary muscle (a catalog target) and its
 * secondary ones (catalog muscle groups) with their weight, already corrected
 * by the database where the catalog was wrong (0.5 each, or 0.25 for a minor one).
 */
export type ExerciseMuscles = { target: string | null; secondary: SecondaryMuscle[] };

const isSecondaryMuscle = (value: unknown): value is SecondaryMuscle => {
  const entry = value as Partial<SecondaryMuscle> | null;
  return (
    typeof entry === "object" &&
    entry !== null &&
    typeof entry.muscle === "string" &&
    typeof entry.weight === "number" &&
    Number.isFinite(entry.weight)
  );
};

// Each id is ~37 characters of the address; 100 keep a request well under URL limits.
const MUSCLES_CHUNK = 100;

/**
 * The muscles of the given catalog exercises, by id, read from the public view
 * `exercise_muscles` (the catalog with its corrections). English names, so any
 * exercise maps the same way (`muscleForName`). Exercises the catalog does not
 * have are missing; a secondary without a name or a weight is left out.
 */
export async function getExerciseMuscles(
  ids: readonly string[]
): Promise<Record<string, ExerciseMuscles>> {
  const chunks: string[][] = [];
  for (let start = 0; start < ids.length; start += MUSCLES_CHUNK) {
    chunks.push(ids.slice(start, start + MUSCLES_CHUNK));
  }

  const answers = await Promise.all(
    chunks.map((chunk) =>
      supabase
        .from("exercise_muscles")
        .select("gymbro_exercise_id, target, secondary")
        .in("gymbro_exercise_id", chunk)
    )
  );

  const muscles: Record<string, ExerciseMuscles> = {};
  for (const { data, error } of answers) {
    if (error) throw error;
    for (const exercise of data ?? []) {
      // `secondary` is plain Json in the generated types; skip a row without an id defensively.
      if (!exercise.gymbro_exercise_id) continue;
      muscles[exercise.gymbro_exercise_id] = {
        target: exercise.target ?? null,
        secondary: Array.isArray(exercise.secondary) ? exercise.secondary.filter(isSecondaryMuscle) : [],
      };
    }
  }
  return muscles;
}
