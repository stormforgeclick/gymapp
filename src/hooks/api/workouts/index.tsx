import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { appendSet, applySetPatch, removeSet, restoredPosition } from "./cache";
import {
  addWorkoutExercise,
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
  swapWorkoutExercise,
  updateWorkoutSet,
  type WorkoutExercise,
  type WorkoutRow,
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
 * Brings back a set that was just deleted, with the weight, reps and done mark
 * it had. It is saved again (the delete is real), so it can fail, for example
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

/**
 * What can be corrected in a set of a finished workout. The done mark, the
 * position and the exercise are fixed once the workout is finished (the database
 * refuses them).
 */
export type FinishedSetPatch = Pick<WorkoutSetPatch, "weight" | "reps">;

/** A finished workout's sets feed the Progress numbers and the history rows. */
const refreshFinishedWorkouts = (qc: QueryClient) =>
  Promise.all([
    qc.invalidateQueries({ queryKey: ["progress"] }),
    qc.invalidateQueries({ queryKey: workoutHistoryKey }),
  ]);

/**
 * Corrects the weight or reps of a set of a finished workout, from its
 * detail in the history. Shown at once; put back if the save fails.
 */
export const useEditFinishedSet = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const key = workoutKey(workoutId, language);

  return useMutation({
    mutationFn: ({ setId, patch }: { setId: string; patch: FinishedSetPatch }) =>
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
    onSettled: () => refreshFinishedWorkouts(qc),
  });
};

/**
 * Deletes a set of a finished workout for good: nothing can be added to a
 * finished workout, so there is no undo. Removed at once; back if it fails.
 */
export const useDeleteFinishedSet = (workoutId: string, language: Language) => {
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
    onSettled: () => refreshFinishedWorkouts(qc),
  });
};

/**
 * Deletes a finished workout with its exercises and sets. It leaves the history
 * at once and comes back if the delete fails. The detail screen leaves on
 * success, so its own data is not touched.
 */
export const useDeleteFinishedWorkout = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (workoutId: string) => discardWorkout(workoutId),
    onMutate: async (workoutId) => {
      await qc.cancelQueries({ queryKey: workoutHistoryKey });
      const previous = qc.getQueryData<InfiniteData<WorkoutRow[]>>(workoutHistoryKey);
      qc.setQueryData<InfiniteData<WorkoutRow[]>>(
        workoutHistoryKey,
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => page.filter((row) => row.id !== workoutId)),
          }
      );
      return { previous };
    },
    onError: (_error, _workoutId, context) => {
      if (context?.previous) qc.setQueryData(workoutHistoryKey, context.previous);
    },
    onSettled: () =>
      Promise.all([
        refreshFinishedWorkouts(qc),
        // The home screen ranks routines by when they were last done.
        qc.invalidateQueries({ queryKey: ["lastWorkouts"] }),
      ]),
  });
};

/**
 * Adds an exercise to this workout only (the routine stays the same) and
 * answers its id. It resolves once the workout's exercises are read again, so
 * the new one is already in the cache for the screen to show.
 */
export const useAddWorkoutExercise = (workoutId: string, language: Language) => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: (gymbroExerciseId: string) =>
      addWorkoutExercise(workoutId, gymbroExerciseId),
    onSuccess: () => qc.invalidateQueries({ queryKey: workoutKey(workoutId, language) }),
  });
};

/**
 * Swaps the exercise of one row of this workout only. The row keeps its sets
 * and their planned reps; the exercises are read again once it is saved.
 */
export const useSwapWorkoutExercise = (workoutId: string, language: Language) => {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: ({
      workoutExerciseId,
      gymbroExerciseId,
    }: {
      workoutExerciseId: string;
      gymbroExerciseId: string;
    }) => swapWorkoutExercise(workoutExerciseId, gymbroExerciseId),
    onSuccess: () => qc.invalidateQueries({ queryKey: workoutKey(workoutId, language) }),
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
