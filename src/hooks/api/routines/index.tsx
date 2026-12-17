import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  createRoutine,
  deleteRoutine,
  getRoutines,
  updateRoutine,
  type CreateRoutineInput,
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
