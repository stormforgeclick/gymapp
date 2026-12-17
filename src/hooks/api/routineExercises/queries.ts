import { reportRoutineEdit } from "@/lib/splitEditing";
import { supabase } from "@/lib/supabase";
import type { Language } from "@/i18n";

export type RoutineExerciseSet = {
  id?: string;
  position: number;
  min_reps: number;
  max_reps: number;
  weight: number | null;
};

export type RoutineExercise = {
  id: string;
  gymbro_exercise_id: string;
  position: number;
  name: string;
  image: string | null;
  muscle_group: string | null;
  sets: RoutineExerciseSet[];
};

export type SetInput = {
  id?: string;
  min_reps: number;
  max_reps: number;
  weight: number | null;
};

export async function getRoutineExercises(
  routineId: string,
  language: Language = "es"
): Promise<RoutineExercise[]> {
  const { data, error } = await supabase.rpc("get_routine_exercises", {
    p_routine_id: routineId,
    p_language: language,
  });
  if (error) throw error;
  return (data ?? []) as RoutineExercise[];
}

export async function addRoutineExercises(
  routineId: string,
  gymbroExerciseIds: string[]
): Promise<string[]> {
  const { data, error } = await supabase.rpc("add_routine_exercises", {
    p_routine_id: routineId,
    p_gymbro_exercise_ids: gymbroExerciseIds,
  });
  if (error) throw error;
  return data ?? [];
}

/** `orderedIds` must be every exercise of the routine, in the new order. */
export async function reorderRoutineExercises(
  routineId: string,
  orderedIds: string[]
): Promise<void> {
  const { error } = await supabase.rpc("reorder_routine_exercises", {
    p_routine_id: routineId,
    p_ids: orderedIds,
  });
  if (error) throw error;
}

/**
 * Also reports the change to the split's editing session: the routine screen
 * calls this directly once its undo toast goes away, even after it is gone.
 */
export async function deleteRoutineExercise(id: string): Promise<string> {
  const { data, error } = await supabase.rpc("delete_routine_exercise", {
    p_id: id,
  });
  if (error) throw error;
  reportRoutineEdit({ routineExerciseId: id });
  return data as string;
}

/**
 * Puts another exercise in the same routine exercise: the row, and with it its
 * position and its sets, stay. A row the user can't see comes back empty.
 */
export async function swapRoutineExercise(
  routineExerciseId: string,
  gymbroExerciseId: string
): Promise<void> {
  const { data, error } = await supabase
    .from("routine_exercises")
    .update({ gymbro_exercise_id: gymbroExerciseId })
    .eq("id", routineExerciseId)
    .select("id");
  if (error) throw error;
  if (!data?.length) {
    throw new Error(`Routine exercise ${routineExerciseId} not found or not owned`);
  }
}

export async function replaceRoutineExerciseSets(
  routineExerciseId: string,
  sets: SetInput[]
): Promise<RoutineExerciseSet[]> {
  const { data, error } = await supabase.rpc("replace_routine_exercise_sets", {
    p_routine_exercise_id: routineExerciseId,
    p_sets: sets,
  });
  if (error) throw error;
  return data ?? [];
}
