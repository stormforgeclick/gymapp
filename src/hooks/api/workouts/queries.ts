import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";
import type { Database } from "@/types/database";

export type WorkoutSetType = Database["public"]["Enums"]["workout_set_type"];

export type WorkoutSet = {
  id: string;
  position: number;
  weight: number | null;
  reps: number | null;
  completed: boolean;
  /**
   * What the set was: normal, warm-up, drop or to failure. Chosen during the
   * workout; warm-ups do not count on the Progress dashboard.
   */
  set_type: WorkoutSetType;
  /** Planned reps from the routine; null for sets added during the workout. */
  target_min_reps: number | null;
  target_max_reps: number | null;
};

export type WorkoutExercise = {
  id: string;
  gymbro_exercise_id: string;
  position: number;
  name: string;
  /** Static thumbnail. */
  image: string | null;
  /** Animated demonstration. */
  gif_url: string | null;
  muscle_group: string | null;
  equipment: string | null;
  sets: WorkoutSet[];
};

export type ActiveWorkout = {
  id: string;
  routine_id: string | null;
  started_at: string;
};

/** One workout row: when it ran and which routine it came from. */
export type WorkoutRow = {
  id: string;
  routine_id: string | null;
  started_at: string;
  /** Null while the workout is still open. */
  finished_at: string | null;
};

export type FinishedWorkout = {
  routine_id: string | null;
  finished_at: string;
};

export type WorkoutSetPatch = Partial<
  Pick<WorkoutSet, "weight" | "reps" | "completed" | "set_type">
>;

export async function getActiveWorkout(): Promise<ActiveWorkout | null> {
  const { data, error } = await supabase
    .from("workouts")
    .select("id, routine_id, started_at")
    .is("finished_at", null)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** The workout with that id; null when there is none (or it belongs to someone else). */
export async function getWorkout(workoutId: string): Promise<WorkoutRow | null> {
  const { data, error } = await supabase
    .from("workouts")
    .select("id, routine_id, started_at, finished_at")
    .eq("id", workoutId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Most recent finished workouts first; enough history to rank routines by staleness. */
export async function getLastWorkouts(limit = 100): Promise<FinishedWorkout[]> {
  const { data, error } = await supabase
    .from("workouts")
    .select("routine_id, finished_at")
    .not("finished_at", "is", null)
    .order("finished_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

/** How many finished workouts one page of the history brings. */
export const HISTORY_PAGE_SIZE = 30;

/**
 * One page of finished workouts, the latest first. Without a cursor it starts at
 * the latest; with one, it continues with the workouts finished before it (the
 * `finished_at` of the last workout of the previous page).
 */
export async function getWorkoutHistory(before: string | null): Promise<WorkoutRow[]> {
  let query = supabase
    .from("workouts")
    .select("id, routine_id, started_at, finished_at")
    .not("finished_at", "is", null);
  if (before) query = query.lt("finished_at", before);

  const { data, error } = await query
    .order("finished_at", { ascending: false })
    .limit(HISTORY_PAGE_SIZE);
  if (error) throw error;
  return data ?? [];
}

export async function getWorkoutExercises(
  workoutId: string,
  language: Language = "es"
): Promise<WorkoutExercise[]> {
  const { data, error } = await supabase.rpc("get_workout_exercises", {
    p_workout_id: workoutId,
    p_language: language,
  });
  if (error) throw error;
  return (data ?? []) as WorkoutExercise[];
}

export async function startWorkout(routineId: string): Promise<string> {
  const { data, error } = await supabase.rpc("start_workout", {
    p_routine_id: routineId,
  });
  if (error) throw error;
  return data as string;
}

export async function finishWorkout(workoutId: string): Promise<void> {
  const { error } = await supabase.rpc("finish_workout", {
    p_workout_id: workoutId,
  });
  if (error) throw error;
}

export async function discardWorkout(workoutId: string): Promise<void> {
  const { error } = await supabase
    .from("workouts")
    .delete()
    .eq("id", workoutId);
  if (error) throw error;
}

export async function updateWorkoutSet(
  setId: string,
  patch: WorkoutSetPatch
): Promise<void> {
  const { error } = await supabase
    .from("workout_sets")
    .update(patch)
    .eq("id", setId);
  if (error) throw error;
}

export async function addWorkoutSet(input: {
  workoutExerciseId: string;
  position: number;
  weight: number | null;
  reps: number | null;
  /** Only set when bringing back a set that was already done; new sets start pending. */
  completed?: boolean;
  /** Only set when bringing back a deleted set; new sets start normal. */
  setType?: WorkoutSetType;
}): Promise<WorkoutSet> {
  const { data, error } = await supabase
    .from("workout_sets")
    .insert({
      workout_exercise_id: input.workoutExerciseId,
      position: input.position,
      weight: input.weight,
      reps: input.reps,
      completed: input.completed ?? false,
      set_type: input.setType ?? "normal",
    })
    .select("id, position, weight, reps, completed, set_type")
    .single();
  if (error) throw error;
  return { ...data, target_min_reps: null, target_max_reps: null } as WorkoutSet;
}

export async function deleteWorkoutSet(setId: string): Promise<void> {
  const { error } = await supabase
    .from("workout_sets")
    .delete()
    .eq("id", setId);
  if (error) throw error;
}
