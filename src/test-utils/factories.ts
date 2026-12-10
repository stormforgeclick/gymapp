import type { ProgressSession } from "@/hooks/api/progress/queries";
import type { RoutineExercise } from "@/hooks/api/routineExercises/queries";
import type { WorkoutExercise, WorkoutSet } from "@/hooks/api/workouts/queries";

export const makeSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: "set-1",
  position: 1,
  weight: null,
  reps: null,
  completed: false,
  completed_at: null,
  target_min_reps: 8,
  target_max_reps: 12,
  ...overrides,
});

export const makeWorkoutExercise = (
  overrides: Partial<WorkoutExercise> = {}
): WorkoutExercise => ({
  id: "we-1",
  gymbro_exercise_id: "ge-1",
  position: 1,
  name: "Exercise",
  image: null,
  gif_url: null,
  muscle_group: null,
  equipment: null,
  sets: [],
  ...overrides,
});

/** One exercise of one finished workout, as the Progress dashboard reads it. */
export const makeProgressSession = (
  overrides: Partial<ProgressSession> = {}
): ProgressSession => ({
  workout_id: "w-1",
  routine_id: null,
  started_at: "2026-11-01T09:00:00Z",
  finished_at: "2026-11-01T10:00:00Z",
  gymbro_exercise_id: "ge-1",
  name: "Exercise",
  muscle_group: null,
  sets: [{ weight: 60, reps: 10 }],
  ...overrides,
});

export const makeRoutineExercise = (
  overrides: Partial<RoutineExercise> = {}
): RoutineExercise => ({
  id: "re-1",
  gymbro_exercise_id: "ge-1",
  position: 1,
  name: "Exercise",
  image: null,
  muscle_group: null,
  sets: [],
  ...overrides,
});
