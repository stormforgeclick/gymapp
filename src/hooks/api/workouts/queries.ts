import { isDuplicateKey, withStatus } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";

export type WorkoutSet = {
  id: string;
  position: number;
  weight: number | null;
  reps: number | null;
  completed: boolean;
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
  Pick<WorkoutSet, "weight" | "reps" | "completed">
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

/**
 * Deletes a workout, open or finished, with its exercises and sets. A database
 * that doesn't let the user delete it deletes nothing without an error (row
 * level security), so the deleted rows are read back and an empty answer fails:
 * the app must never say it is gone while it still counts in Progress.
 */
export async function discardWorkout(workoutId: string): Promise<void> {
  const { data, error } = await supabase
    .from("workouts")
    .delete()
    .eq("id", workoutId)
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(`Workout ${workoutId} was not deleted`);
  }
}

/**
 * Changes a set. A set the user can't see (deleted, or of another account) is
 * skipped without an error (row level security), so the changed rows are read
 * back and an empty answer fails: the change was not saved. Errors keep their
 * HTTP status, to tell a server that failed for a moment from a refusal.
 */
export async function updateWorkoutSet(
  setId: string,
  patch: WorkoutSetPatch
): Promise<void> {
  const { data, error, status } = await supabase
    .from("workout_sets")
    .update(patch)
    .eq("id", setId)
    .select("id");
  if (error) throw withStatus(error, status);
  if (!data || data.length === 0) {
    throw new Error(`Workout set ${setId} was not updated`);
  }
}

/**
 * Saves a new set. With an `id` (made on the phone) it is safe to send again: if
 * the database already has a set with that id, the first try saved it, so the
 * set is answered as saved instead of failing.
 */
export async function addWorkoutSet(input: {
  id?: string;
  workoutExerciseId: string;
  position: number;
  weight: number | null;
  reps: number | null;
  /** Only set when bringing back a set that was already done; new sets start pending. */
  completed?: boolean;
}): Promise<WorkoutSet> {
  const { data, error, status } = await supabase
    .from("workout_sets")
    .insert({
      ...(input.id ? { id: input.id } : {}),
      workout_exercise_id: input.workoutExerciseId,
      position: input.position,
      weight: input.weight,
      reps: input.reps,
      completed: input.completed ?? false,
    })
    .select("id, position, weight, reps, completed")
    .single();
  if (error) {
    if (input.id && isDuplicateKey(error, "workout_sets_pkey")) {
      return {
        id: input.id,
        position: input.position,
        weight: input.weight,
        reps: input.reps,
        completed: input.completed ?? false,
        target_min_reps: null,
        target_max_reps: null,
      };
    }
    throw withStatus(error, status);
  }
  return { ...data, target_min_reps: null, target_max_reps: null } as WorkoutSet;
}

/**
 * Adds an exercise to an open workout, after its last one, with one empty set.
 * Only this workout changes: the routine stays the same, and the exercise has no
 * planned reps. Answers the new workout exercise's id. Sending an `id` makes it
 * safe to send again: the same id is not added twice.
 */
export async function addWorkoutExercise(
  workoutId: string,
  gymbroExerciseId: string,
  id?: string
): Promise<string> {
  const { data, error, status } = await supabase.rpc("add_workout_exercise", {
    p_workout_id: workoutId,
    p_gymbro_exercise_id: gymbroExerciseId,
    ...(id ? { p_id: id } : {}),
  });
  if (error) throw withStatus(error, status);
  if (!data) throw new Error("add_workout_exercise returned no id");
  return data;
}

/**
 * Swaps the exercise of one row of an open workout, for this workout only. The
 * row keeps its position, its sets with what was logged, and its routine
 * exercise, so the planned reps stay. A row the user can't change is skipped
 * without an error (row level security), so the changed rows are read back and
 * an empty answer fails; a finished workout is refused by the database.
 */
export async function swapWorkoutExercise(
  workoutExerciseId: string,
  gymbroExerciseId: string
): Promise<void> {
  const { data, error, status } = await supabase
    .from("workout_exercises")
    .update({ gymbro_exercise_id: gymbroExerciseId })
    .eq("id", workoutExerciseId)
    .select("id");
  if (error) throw withStatus(error, status);
  if (!data || data.length === 0) {
    throw new Error(`Workout exercise ${workoutExerciseId} was not swapped`);
  }
}

/** Deletes a set. Deleting one that is already gone is no error, so sending it twice is safe. */
export async function deleteWorkoutSet(setId: string): Promise<void> {
  const { error, status } = await supabase
    .from("workout_sets")
    .delete()
    .eq("id", setId);
  if (error) throw withStatus(error, status);
}
