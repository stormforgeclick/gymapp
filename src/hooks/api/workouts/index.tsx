import {
  type InfiniteData,
  type MutateOptions,
  type QueryClient,
  type UseMutationResult,
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";

import { useIsOnline } from "@/hooks/useIsOnline";
import type { Language } from "@/i18n";
import { newId } from "@/lib/id";
import { deviceTimeZone } from "@/lib/timeZone";
import { shiftDays } from "@/lib/workoutDay";
import { applySetPatch, removeSet } from "./cache";
import {
  dropWorkoutMutations,
  isPendingWorkoutChange,
  isStuckWorkoutChange,
  isWorkoutChange,
  watchWorkoutFailures,
  workoutMutations,
  workoutScope,
} from "./offline";
import {
  deleteWorkoutSet,
  discardWorkout,
  finishWorkout,
  getActiveWorkout,
  getLastWorkouts,
  getWorkout,
  getWorkoutExercises,
  getWorkoutHistory,
  HISTORY_PAGE_SIZE,
  moveFinishedWorkout,
  startWorkout,
  updateWorkoutSet,
  withCompletedAt,
  type WorkoutExercise,
  type WorkoutRow,
  type HistoryWorkout,
  type WorkoutSet,
  type WorkoutSetPatch,
} from "./queries";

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

/** The key of the history of finished workouts. */
export const workoutHistoryKey = ["workoutHistory"] as const;

/** The finished workouts, latest first, a page at a time, with when their sets were checked. */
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

/**
 * Finishes a workout. Given the workout, it waits behind that workout's changes
 * not yet saved (same scope), so it never finishes before what was logged is in.
 */
export const useFinishWorkout = (workoutId?: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => finishWorkout(id),
    scope: workoutId ? workoutScope(workoutId) : undefined,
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

/**
 * Deletes an open workout. Its changes still waiting are dropped only once the
 * delete is saved, so none is sent after it; if the delete fails they stay and
 * are sent, and the workout stays as it was.
 */
export const useDiscardWorkout = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (workoutId: string) => discardWorkout(workoutId),
    onSuccess: (_data, workoutId) => {
      dropWorkoutMutations(qc, workoutId);
      return qc.invalidateQueries({ queryKey: ["activeWorkout"] });
    },
  });
};

/**
 * The mutation of a change to the open workout. The hooks keep the screen's
 * calls short: they add the workout (and the ids made on the phone) to what the
 * screen passes, since a change sent after a restart only has its variables.
 */
function withVariables<TData, TVariables, TContext, TInput>(
  mutation: UseMutationResult<TData, Error, TVariables, TContext>,
  toVariables: (input: TInput) => TVariables
) {
  return {
    ...mutation,
    mutate: (input: TInput, options?: MutateOptions<TData, Error, TVariables, TContext>) =>
      mutation.mutate(toVariables(input), options),
    mutateAsync: (input: TInput, options?: MutateOptions<TData, Error, TVariables, TContext>) =>
      mutation.mutateAsync(toVariables(input), options),
  };
}

/**
 * Edits to a set are applied to the cache first so the table feels instant;
 * if the save fails the previous data is restored. Offline the edit waits and
 * is sent once there is a connection. Checking a set adds the moment it was
 * checked, by the phone's clock, and unchecking it clears it (`withCompletedAt`):
 * it goes in the change itself, so it is kept while the change waits offline.
 */
export const useUpdateWorkoutSet = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.updateSet(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(mutation, ({ setId, patch }: { setId: string; patch: WorkoutSetPatch }) => ({
    workoutId,
    setId,
    patch: withCompletedAt(patch),
  }));
};

/** The new set shows at once, with an id made on the phone that later edits use. */
export const useAddWorkoutSet = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.addSet(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(
    mutation,
    (input: { workoutExerciseId: string; position: number; weight: number | null; reps: number | null }) => ({
      workoutId,
      id: newId(),
      ...input,
    })
  );
};

/**
 * Brings back a set that was just deleted (see `workoutMutations.restoreSet`).
 * It returns with a new id, made on the phone.
 */
export const useRestoreWorkoutSet = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.restoreSet(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(mutation, (input: { workoutExerciseId: string; set: WorkoutSet }) => ({
    workoutId,
    id: newId(),
    ...input,
  }));
};

export const useDeleteWorkoutSet = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.deleteSet(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(mutation, (setId: string) => ({ workoutId, setId }));
};

/**
 * Adds an exercise to this workout only (the routine stays the same) and
 * answers its id, made on the phone so sending it twice adds it once.
 */
export const useAddWorkoutExercise = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.addExercise(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(mutation, (gymbroExerciseId: string) => ({
    workoutId,
    gymbroExerciseId,
    id: newId(),
  }));
};

/** Swaps the exercise of one row of this workout only (see `workoutMutations.swapExercise`). */
export const useSwapWorkoutExercise = (workoutId: string) => {
  const qc = useQueryClient();
  const mutation = useMutation({
    ...workoutMutations.swapExercise(qc),
    scope: workoutScope(workoutId),
  });
  return withVariables(
    mutation,
    (input: { workoutExerciseId: string; gymbroExerciseId: string }) => ({ workoutId, ...input })
  );
};

/**
 * The connection and the changes of this workout not yet saved. `uploading` is
 * true while sending what waited offline (or what is being tried again), not for
 * each change saved right away. `stuck` is true while online and a change has
 * failed `STUCK_AFTER_FAILURES` times in a row on the server or the network
 * (tries made signed out do not count): it is still tried again, and finishing
 * waits behind it.
 */
export const useWorkoutSync = (workoutId: string, onRefused?: () => void) => {
  const qc = useQueryClient();
  // Counts the failures toward stuck; `registerWorkoutOffline` already does on the app's client.
  useState(() => watchWorkoutFailures(qc));
  const isOnline = useIsOnline();
  const failures = useMutationState<number>({
    filters: { predicate: isPendingWorkoutChange(workoutId) },
    select: (mutation) => mutation.state.failureCount,
  });
  const stuckChanges = useMutationState<boolean>({
    filters: { predicate: isPendingWorkoutChange(workoutId) },
    select: isStuckWorkoutChange,
  });
  const pending = failures.length;
  // Whether changes piled up offline; it lasts until all of them are saved.
  const [backlog, setBacklog] = useState(false);
  if (!isOnline && pending > 0 && !backlog) setBacklog(true);
  if (pending === 0 && backlog) setBacklog(false);

  // A change that waited (paused, tried again, or restored after a restart) and
  // then was refused is told once its queue is done and the workout is read again.
  // One made online and refused at once only gets the screen's own message.
  const refused = useRef(false);
  const waited = useRef(new Set<number>());
  const [refusals, setRefusals] = useState(0);
  const onRefusedRef = useRef(onRefused);
  useEffect(() => {
    onRefusedRef.current = onRefused;
  });
  useEffect(() => {
    const cache = qc.getMutationCache();
    const ids = waited.current;
    // Already waiting when the screen opens: queued before, or restored from the phone.
    cache
      .findAll({ predicate: isPendingWorkoutChange(workoutId) })
      .forEach((mutation) => ids.add(mutation.mutationId));
    return cache.subscribe((event) => {
      if (event.type !== "added" && event.type !== "updated") return;
      const { mutation } = event;
      if (!isWorkoutChange(workoutId)(mutation)) return;
      if (event.type === "updated" && event.action.type === "error") {
        if (ids.delete(mutation.mutationId)) {
          refused.current = true;
          setRefusals((count) => count + 1);
        }
      } else if (
        mutation.state.isPaused ||
        mutation.state.failureCount > 0 ||
        (event.type === "added" && mutation.state.status === "pending")
      ) {
        ids.add(mutation.mutationId);
      } else if (mutation.state.status === "success") {
        ids.delete(mutation.mutationId);
      }
    });
  }, [qc, workoutId]);
  useEffect(() => {
    if (pending > 0 || !refused.current) return;
    refused.current = false;
    onRefusedRef.current?.();
  }, [pending, refusals]);

  return {
    isOnline,
    pending,
    uploading: isOnline && pending > 0 && (backlog || failures.some((count) => count > 0)),
    stuck: isOnline && stuckChanges.some(Boolean),
  };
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
      const previous = qc.getQueryData<InfiniteData<HistoryWorkout[]>>(workoutHistoryKey);
      qc.setQueryData<InfiniteData<HistoryWorkout[]>>(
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
 * A move of a finished workout: `days` whole days, and the `started_at` the app
 * saw, so a move sent again after it was saved is refused instead of applied twice.
 */
export type MoveFinishedWorkout = { days: number; expectedStartedAt: string };

/**
 * Moves a finished workout to another day: `days` whole days on the phone's
 * calendar (negative is back), so its start, end and the time of every set done
 * keep their time of day and it counts on the new day. Shown at once on the
 * detail; put back if the move fails. A move refused because the workout was
 * already moved (`isWorkoutAlreadyMoved`) is put back too, and the workout is
 * read again when it settles, so the screen shows where it really is. The day it
 * counts on feeds the history, Progress (streak, week, counts) and the exercise
 * chart, so they are read again.
 */
export const useMoveFinishedWorkout = (workoutId: string, language: Language) => {
  const qc = useQueryClient();
  const rowKey = ["workout", workoutId] as const;
  const exercisesKey = workoutKey(workoutId, language);

  return useMutation({
    // The days are counted in the JavaScript engine's zone (daysBetween); the
    // database moves them in deviceTimeZone()'s, expected to be the same one.
    mutationFn: ({ days, expectedStartedAt }: MoveFinishedWorkout) =>
      moveFinishedWorkout(workoutId, days, deviceTimeZone(), expectedStartedAt),
    onMutate: async ({ days }) => {
      await Promise.all([
        qc.cancelQueries({ queryKey: rowKey }),
        qc.cancelQueries({ queryKey: exercisesKey }),
      ]);
      const previousRow = qc.getQueryData<WorkoutRow | null>(rowKey);
      const previousExercises = qc.getQueryData<WorkoutExercise[]>(exercisesKey);
      qc.setQueryData<WorkoutRow | null>(
        rowKey,
        (data) =>
          data && {
            ...data,
            started_at: shiftDays(data.started_at, days),
            finished_at: shiftDays(data.finished_at, days),
          }
      );
      qc.setQueryData<WorkoutExercise[]>(
        exercisesKey,
        (data) =>
          data?.map((exercise) => ({
            ...exercise,
            sets: exercise.sets.map((set) => ({ ...set, completed_at: shiftDays(set.completed_at, days) })),
          }))
      );
      return { previousRow, previousExercises };
    },
    onError: (_error, _move, context) => {
      if (context?.previousRow !== undefined) qc.setQueryData(rowKey, context.previousRow);
      if (context?.previousExercises) qc.setQueryData(exercisesKey, context.previousExercises);
    },
    onSettled: () =>
      Promise.all([
        refreshFinishedWorkouts(qc),
        qc.invalidateQueries({ queryKey: rowKey }),
        // Every language's copy of its sets.
        qc.invalidateQueries({ queryKey: ["workoutExercises", workoutId] }),
        // The home screen ranks routines by when they were last done.
        qc.invalidateQueries({ queryKey: ["lastWorkouts"] }),
      ]),
  });
};
