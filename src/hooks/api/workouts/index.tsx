import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { appendSet, applySetPatch, removeSet, restoredPosition } from "./cache";
import {
  addWorkoutSet,
  deleteWorkoutSet,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  getLastWorkouts,
  getWorkout,
  getWorkoutExercises,
  getWorkoutHistory,
  HISTORY_PAGE_SIZE,
  startWorkout,
  updateWorkoutSet,
  type WorkoutExercise,
  type WorkoutSet,
  type WorkoutSetPatch,
} from "./queries";
import type { Language } from "@/i18n";

const workoutKey = (workoutId: string, language: Language) =>
  ["workoutExercises", workoutId, language] as const;

export const useActiveWorkout = () =>
  useQuery({
    queryKey: ["activeWorkout"],
    queryFn: getActiveWorkout,
  });

export const useLastWorkouts = () =>
  useQuery({
    queryKey: ["lastWorkouts"],
    queryFn: () => getLastWorkouts(),
  });

/** The finished workouts, latest first, a page at a time. */
export const workoutHistoryKey = ["workoutHistory"] as const;

export const useWorkoutHistory = () =>
  useInfiniteQuery({
    queryKey: workoutHistoryKey,
    queryFn: ({ pageParam }) => getWorkoutHistory(pageParam),
    initialPageParam: null as string | null,
    // A short page is the last one; otherwise continue before its oldest workout.
    getNextPageParam: (lastPage) =>
      lastPage.length < HISTORY_PAGE_SIZE
        ? undefined
        : lastPage[lastPage.length - 1].finished_at,
  });

export const useWorkout = (workoutId: string) =>
  useQuery({
    queryKey: ["workout", workoutId],
    queryFn: () => getWorkout(workoutId),
    enabled: !!workoutId,
  });

export const useWorkoutExercises = (
  workoutId: string,
  language: Language = "es"
) =>
  useQuery({
    queryKey: workoutKey(workoutId, language),
    queryFn: () => getWorkoutExercises(workoutId, language),
    enabled: !!workoutId,
  });

export const useStartWorkout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (routineId: string) => startWorkout(routineId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["activeWorkout"] }),
  });
};

export const useFinishWorkout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workoutId: string) => finishWorkout(workoutId),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["activeWorkout"] }),
        qc.invalidateQueries({ queryKey: ["lastWorkouts"] }),
        // A finished workout is a new session on the Progress dashboard.
        qc.invalidateQueries({ queryKey: ["progress"] }),
        // ...and the newest entry of the history.
        qc.invalidateQueries({ queryKey: workoutHistoryKey }),
      ]),
  });
};

export const useDiscardWorkout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workoutId: string) => discardWorkout(workoutId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["activeWorkout"] }),
  });
};

/**
 * Edits to a set are applied to the cache first so the table feels instant;
 * if the save fails the previous data is restored.
 */
export const useUpdateWorkoutSet = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const key = workoutKey(workoutId, language);

  return useMutation({
    mutationFn: ({ setId, patch }: { setId: string; patch: WorkoutSetPatch }) =>
      updateWorkoutSet(setId, patch),
    onMutate: async ({ setId, patch }) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<WorkoutExercise[]>(key);
      qc.setQueryData<WorkoutExercise[]>(
        key,
        (data) => data && applySetPatch(data, setId, patch)
      );
      return { previous };
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
  });
};

export const useAddWorkoutSet = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const key = workoutKey(workoutId, language);

  return useMutation({
    mutationFn: addWorkoutSet,
    onSuccess: (created: WorkoutSet, { workoutExerciseId }) => {
      qc.setQueryData<WorkoutExercise[]>(
        key,
        (data) => data && appendSet(data, workoutExerciseId, created)
      );
    },
  });
};

/**
 * Brings back a set that was just deleted, with the weight, reps, done mark and
 * type it had. It is saved again (the delete is real), so it can fail, for example
 * when the workout was finished in the meantime.
 */
export const useRestoreWorkoutSet = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const key = workoutKey(workoutId, language);

  return useMutation({
    mutationFn: ({
      workoutExerciseId,
      set,
    }: {
      workoutExerciseId: string;
      set: WorkoutSet;
    }) => {
      // Read now, not when it was deleted: the person may have added a set since.
      const remaining =
        qc
          .getQueryData<WorkoutExercise[]>(key)
          ?.find((exercise) => exercise.id === workoutExerciseId)?.sets ?? [];

      return addWorkoutSet({
        workoutExerciseId,
        position: restoredPosition(remaining, set),
        weight: set.weight,
        reps: set.reps,
        completed: set.completed,
        setType: set.set_type,
      });
    },
    onSuccess: (created, { workoutExerciseId, set }) => {
      // The planned reps belong to a position, so they only come back with the set
      // when it landed on the position it had.
      const restored =
        created.position === set.position
          ? {
              ...created,
              target_min_reps: set.target_min_reps,
              target_max_reps: set.target_max_reps,
            }
          : created;

      qc.setQueryData<WorkoutExercise[]>(
        key,
        (data) => data && appendSet(data, workoutExerciseId, restored)
      );
    },
  });
};

export const useDeleteWorkoutSet = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const key = workoutKey(workoutId, language);

  return useMutation({
    mutationFn: (setId: string) => deleteWorkoutSet(setId),
    onMutate: async (setId) => {
      await qc.cancelQueries({ queryKey: key });
      const previous = qc.getQueryData<WorkoutExercise[]>(key);
      qc.setQueryData<WorkoutExercise[]>(
        key,
        (data) => data && removeSet(data, setId)
      );
      return { previous };
    },
    onError: (_error, _setId, context) => {
      if (context?.previous) qc.setQueryData(key, context.previous);
    },
  });
};
