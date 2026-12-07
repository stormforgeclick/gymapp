import type {
  WorkoutExercise,
  WorkoutSet,
  WorkoutSetType,
} from "@/hooks/api/workouts/queries";

/** Completed and total sets across the whole workout. */
export const countSets = (exercises: WorkoutExercise[]) => {
  const sets = exercises.flatMap((exercise) => exercise.sets);
  return { done: sets.filter((set) => set.completed).length, total: sets.length };
};

/** An exercise is done once it has sets and every one of them is marked done. */
export const isExerciseComplete = (exercise: WorkoutExercise) =>
  exercise.sets.length > 0 && exercise.sets.every((set) => set.completed);

const TYPE_LETTERS: Record<Exclude<WorkoutSetType, "normal">, string> = {
  warmup: "W",
  drop: "D",
  failure: "F",
};

/**
 * What the set column shows for each set: normal sets are numbered from 1, the
 * others show W, D or F and take no number.
 */
export const setLabels = (sets: WorkoutSet[]) => {
  let count = 0;
  return sets.map((set) =>
    set.set_type === "normal" ? String(++count) : TYPE_LETTERS[set.set_type]
  );
};

const TYPE_ORDER: WorkoutSetType[] = ["normal", "warmup", "drop", "failure"];

/** The type a set gets when its number is tapped; after failure it is normal again. */
export const nextSetType = (type: WorkoutSetType): WorkoutSetType =>
  TYPE_ORDER[(TYPE_ORDER.indexOf(type) + 1) % TYPE_ORDER.length];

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
