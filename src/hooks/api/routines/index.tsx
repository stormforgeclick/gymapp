import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { reorderSplitRoutines } from "./cache";
import {
  createRoutine,
  deleteRoutine,
  duplicateRoutine,
  getRoutineCopyUpdate,
  getRoutines,
  isCopySourceChanged,
  reorderRoutines,
  updateRoutine,
  updateRoutineCopy,
  type CreateRoutineInput,
  type DuplicateRoutineInput,
  type Routine,
  type UpdateRoutineCopyInput,
  type UpdateRoutineInput,
} from "./queries";
import type { Language } from "@/i18n";
import { reportRoutineEdit } from "@/lib/splitEditing";

export const useRoutines = (language: Language = "es") =>
  useQuery({
    queryKey: ["routines", language],
    queryFn: () => getRoutines(language),
  });

export const useCreateRoutine = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateRoutineInput) => createRoutine(input),
    // A split's routine count comes with the list of splits.
    onSuccess: (routine) => {
      reportRoutineEdit({ splitId: routine.split_id, routineId: routine.id });
      return Promise.all([
        qc.invalidateQueries({ queryKey: ["routines"] }),
        qc.invalidateQueries({ queryKey: ["splits"] }),
      ]);
    },
  });
};

export const useUpdateRoutine = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateRoutineInput) => updateRoutine(input),
    onSuccess: (routine) => {
      reportRoutineEdit({ splitId: routine.split_id, routineId: routine.id });
      return qc.invalidateQueries({ queryKey: ["routines"] });
    },
  });
};

/**
 * "Duplicar rutina": the new routine is a change to the original's split
 * (reported with the new routine, before the lists refresh). The lists also
 * refresh after a failure: the copy may have been made even though its answer
 * was lost, and it must show up before the user tries again.
 */
export const useDuplicateRoutine = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DuplicateRoutineInput) => duplicateRoutine(input),
    onSuccess: (routine) => {
      reportRoutineEdit({ splitId: routine.split_id, routineId: routine.id });
    },
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["routines"] }),
        qc.invalidateQueries({ queryKey: ["splits"] }),
      ]),
  });
};

export type ReorderRoutinesInput = { splitId: string; ids: string[] };

const REORDER_ROUTINES_KEY = ["reorderRoutines"] as const;

/**
 * The split edit mode on Routines: a new order for a split's routines. It shows
 * right away (in every cached list of routines) and is rolled back if saving
 * fails. Once saved it is a change to the split, in "Editando" (no routine's
 * content changed, so no routine is named). The lists are only refetched once
 * the last pending reorder is done, so a quick second drag isn't undone by the
 * answer to the first.
 */
export const useReorderRoutines = () => {
  const qc = useQueryClient();

  return useMutation({
    mutationKey: REORDER_ROUTINES_KEY,
    mutationFn: ({ splitId, ids }: ReorderRoutinesInput) => reorderRoutines(splitId, ids),
    onMutate: async ({ splitId, ids }) => {
      await qc.cancelQueries({ queryKey: ["routines"] });
      // Only the lists of routines: other entries under "routines" (a copy's
      // update) are not lists.
      const previous = qc
        .getQueriesData({ queryKey: ["routines"] })
        .filter(([, data]) => Array.isArray(data));
      for (const [key, data] of previous) {
        qc.setQueryData(key, reorderSplitRoutines(data as Routine[], splitId, ids));
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      for (const [key, data] of context?.previous ?? []) qc.setQueryData(key, data);
    },
    onSuccess: (_data, { splitId }) => reportRoutineEdit({ splitId }),
    onSettled: () => {
      if (qc.isMutating({ mutationKey: REORDER_ROUTINES_KEY }) <= 1) {
        return qc.invalidateQueries({ queryKey: ["routines"] });
      }
    },
  });
};

const copyUpdateKey = (routineId: string) => ["routines", "copy-update", routineId];

/**
 * Whether the user's copy has an update from its source ("Actualizar mi copia").
 * Under `routines`, so any change to a routine refreshes it.
 */
export const useRoutineCopyUpdate = (routineId: string) =>
  useQuery({
    queryKey: copyUpdateKey(routineId),
    queryFn: () => getRoutineCopyUpdate(routineId),
    enabled: !!routineId,
  });

/**
 * "Actualizar mi copia": the copy becomes exactly its source. It counts as a
 * change to the copy's split (reported before the lists refresh). If the
 * source changed again meanwhile, the banner is read again.
 */
export const useUpdateRoutineCopy = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateRoutineCopyInput) => updateRoutineCopy(input),
    onSuccess: (_data, { routineId }) => {
      reportRoutineEdit({ routineId });
      return Promise.all([
        qc.invalidateQueries({ queryKey: ["routines"] }),
        qc.invalidateQueries({ queryKey: ["routineExercises", routineId] }),
      ]);
    },
    onError: (error, { routineId }) => {
      if (isCopySourceChanged(error)) {
        return qc.invalidateQueries({ queryKey: copyUpdateKey(routineId) });
      }
    },
  });
};

export const useDeleteRoutine = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteRoutine(id),
    // Deleting also discards the routine's workout in progress. Reported first,
    // while the cached lists still say which split the routine was in.
    onSuccess: (_archivedId, id) => {
      reportRoutineEdit({ routineId: id });
      return Promise.all([
        qc.invalidateQueries({ queryKey: ["routines"] }),
        qc.invalidateQueries({ queryKey: ["splits"] }),
        qc.invalidateQueries({ queryKey: ["activeWorkout"] }),
      ]);
    },
  });
};
