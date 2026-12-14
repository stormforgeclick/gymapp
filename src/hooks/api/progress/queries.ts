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

/**
 * The muscles of one catalog exercise, by their English names: its primary
 * muscle (`targets`) and its secondary ones (`exercise_secondary_muscles`).
 * `name` is its English catalog name (`exercise_names.name_en`), which muscle
 * load uses to correct those muscles (`correctionFor`); without it they count
 * as the catalog says.
 */
export type ExerciseMuscles = { name?: string | null; target: string | null; secondary: string[] };

// Each id is ~37 characters of the address; 100 keep a request well under URL limits.
const MUSCLES_CHUNK = 100;

/**
 * The muscles of the given catalog exercises, by id, read straight from the
 * public catalog (`gymbro_exercises` → `exercise_names`, `targets`,
 * `exercise_secondary_muscles` → `muscle_groups`). English names, so any exercise maps the same way
 * (`muscleForName`). Exercises the catalog does not have are missing.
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
        .from("gymbro_exercises")
        .select(
          "id, exercise_names(name_en), targets(name_en), exercise_secondary_muscles(muscle_groups(name_en))"
        )
        .in("id", chunk)
    )
  );

  const muscles: Record<string, ExerciseMuscles> = {};
  for (const { data, error } of answers) {
    if (error) throw error;
    for (const exercise of data ?? []) {
      muscles[exercise.id] = {
        name: exercise.exercise_names?.name_en ?? null,
        target: exercise.targets?.name_en ?? null,
        secondary: exercise.exercise_secondary_muscles.flatMap((row) =>
          row.muscle_groups?.name_en ? [row.muscle_groups.name_en] : []
        ),
      };
    }
  }
  return muscles;
}
