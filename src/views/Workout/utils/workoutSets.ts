import type {
  WorkoutExercise,
  WorkoutSet,
  WorkoutSetPatch,
} from "@/hooks/api/workouts/queries";
import { parseNumber } from "@/lib/numbers";

/** The planned reps a row hints at. */
export type SetPlan = { min: number | null; max: number | null };

export type SetDraft = {
  weightText?: string;
  repsText?: string;
};

/** Completed and total sets across the whole workout. */
export const countSets = (exercises: WorkoutExercise[]) => {
  const sets = exercises.flatMap((exercise) => exercise.sets);
  return { done: sets.filter((set) => set.completed).length, total: sets.length };
};

/** An exercise is done once it has sets and every one of them is marked done. */
export const isExerciseComplete = (exercise: WorkoutExercise) =>
  exercise.sets.length > 0 && exercise.sets.every((set) => set.completed);

/**
 * Sets added during the workout have no planned reps, so they inherit the
 * hint from the set above: its planned range, or else the reps it did.
 */
export function resolveSetPlaceholders(sets: WorkoutSet[]): SetPlan[] {
  const placeholders: SetPlan[] = [];
  let fallback: SetPlan = { min: null, max: null };
  for (const set of sets) {
    // `!=` on purpose: a missing field (undefined) inherits too, as a null one.
    if (set.target_min_reps != null) {
      fallback = { min: set.target_min_reps, max: set.target_max_reps ?? null };
    } else if (set.reps != null) {
      fallback = { min: set.reps, max: null };
    }
    placeholders.push(fallback);
  }
  return placeholders;
}

/** Index of the next uncompleted set in the exercise, or `-1` when all sets are done. */
export const getActiveSetIndex = (exercise: WorkoutExercise): number =>
  exercise.sets.findIndex((set) => !set.completed);

/**
 * Builds the patch to mark `set` completed, saving any typed weight/reps or
 * falling back to `placeholderReps` when reps were left empty.
 */
export function buildCompleteSetPatch(
  set: WorkoutSet,
  placeholderReps: number | null,
  draft?: SetDraft
): WorkoutSetPatch {
  const patch: WorkoutSetPatch = { completed: true };

  if (draft?.weightText !== undefined) {
    const weight = parseNumber(draft.weightText);
    if (weight !== undefined && weight !== set.weight) {
      patch.weight = weight;
    }
  }

  const typedReps =
    draft?.repsText !== undefined
      ? parseNumber(draft.repsText, { integer: true })
      : undefined;
  const reps = typedReps ?? set.reps ?? placeholderReps;
  if (reps !== null && reps !== set.reps) {
    patch.reps = reps;
  }

  return patch;
}

/**
 * What a new set of the exercise starts with: it follows the last set, using
 * the planned reps when that one has none.
 */
export const nextSetDefaults = (exercise: WorkoutExercise) => {
  const last = exercise.sets[exercise.sets.length - 1];
  return {
    position: Math.max(0, ...exercise.sets.map((set) => set.position)) + 1,
    weight: last?.weight ?? null,
    reps: last?.reps ?? last?.target_min_reps ?? null,
  };
};
