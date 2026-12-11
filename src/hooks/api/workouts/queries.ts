import { isDuplicateKey, withStatus } from "@/lib/errors";
import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";

export type WorkoutSet = {
  id: string;
  position: number;
  weight: number | null;
  reps: number | null;
  completed: boolean;
  /**
   * When the set was checked, by the phone's clock. Null while it is not done,
   * and for sets done before the time was kept.
   */
  completed_at: string | null;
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

/**
 * A workout of the history, with when each of its checked sets was checked (the
 * sets without a time are left out), to tell the day it counts on (`workoutDay`).
 */
export type HistoryWorkout = WorkoutRow & { completed_times: string[] };

export type FinishedWorkout = {
  routine_id: string | null;
  finished_at: string;
};

export type WorkoutSetPatch = Partial<
  Pick<WorkoutSet, "weight" | "reps" | "completed" | "completed_at">
>;

/**
 * Adds to a change that checks a set the moment it was checked, by the phone's
 * clock, and clears it when the change unchecks the set. It is added when the
 * change is made, so a set checked offline keeps the time it was checked, not
 * the time it reaches the server. A time already in the change is kept.
 */
export function withCompletedAt(patch: WorkoutSetPatch, now: Date = new Date()): WorkoutSetPatch {
  if (patch.completed === true && patch.completed_at === undefined) {
    return { ...patch, completed_at: now.toISOString() };
  }
  if (patch.completed === false) return { ...patch, completed_at: null };
  return patch;
}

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
 * `finished_at` of the last workout of the previous page). Each workout brings
 * when its sets were checked, for the day it is shown on; the order and the
 * pages stay by `finished_at`.
 */
export async function getWorkoutHistory(before: string | null): Promise<HistoryWorkout[]> {
  let query = supabase
    .from("workouts")
    .select("id, routine_id, started_at, finished_at, workout_exercises(workout_sets(completed_at))")
    .not("finished_at", "is", null);
  if (before) query = query.lt("finished_at", before);

  const { data, error } = await query
    .order("finished_at", { ascending: false })
    .limit(HISTORY_PAGE_SIZE);
  if (error) throw error;
  return (data ?? []).map(({ workout_exercises: exercises, ...row }) => ({
    ...row,
    completed_times: (exercises ?? []).flatMap((exercise) =>
      exercise.workout_sets.flatMap((set) => (set.completed_at ? [set.completed_at] : []))
    ),
  }));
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

/** A set's values as the database saved them (a weight is rounded to hundredths, `numeric(8,2)`). */
export type SavedSet = Pick<WorkoutSet, "id" | "weight" | "reps" | "completed" | "completed_at">;

/**
 * Changes a set and answers it as the database saved it. A set the user can't
 * see (deleted, or of another account) is skipped without an error (row level
 * security), so the changed rows are read back and an empty answer fails: the
 * change was not saved. Errors keep their HTTP status, to tell a server that
 * failed for a moment from a refusal.
 */
export async function updateWorkoutSet(
  setId: string,
  patch: WorkoutSetPatch
): Promise<SavedSet> {
  const { data, error, status } = await supabase
    .from("workout_sets")
    .update(patch)
    .eq("id", setId)
    .select("id, weight, reps, completed, completed_at");
  if (error) throw withStatus(error, status);
  if (!data || data.length === 0) {
    throw new Error(`Workout set ${setId} was not updated`);
  }
  return data[0] as SavedSet;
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
  /** When the set being brought back was checked; only sent when given. */
  completed_at?: string | null;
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
      ...(input.completed_at !== undefined ? { completed_at: input.completed_at } : {}),
    })
    .select("id, position, weight, reps, completed, completed_at")
    .single();
  if (error) {
    if (input.id && isDuplicateKey(error, "workout_sets_pkey")) {
      return {
        id: input.id,
        position: input.position,
        weight: input.weight,
        reps: input.reps,
        completed: input.completed ?? false,
        completed_at: input.completed_at ?? null,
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

/**
 * Moves a finished workout by whole days on the calendar of `timeZone` (the
 * phone's): its start, its end and the time of every set done keep their time of
 * day. The database only lets the owner move a finished workout, never to a day
 * after today (in that time zone). `expectedStartedAt` is the start the app saw:
 * if the workout starts elsewhere now (the move was already made and its answer
 * lost), nothing moves and it fails with code P0409 (`isWorkoutAlreadyMoved`),
 * so sending it again never moves it twice.
 */
export async function moveFinishedWorkout(
  workoutId: string,
  days: number,
  timeZone: string,
  expectedStartedAt: string
): Promise<void> {
  const { error, status } = await supabase.rpc("move_finished_workout", {
    p_workout_id: workoutId,
    p_days: days,
    p_time_zone: timeZone,
    p_expected_started_at: expectedStartedAt,
  });
  if (error) throw withStatus(error, status);
}
