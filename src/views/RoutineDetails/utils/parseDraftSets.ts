import type {
  RoutineExerciseSet,
  SetInput,
} from "@/hooks/api/routineExercises/queries";
import { parseNumber } from "@/lib/numbers";
import { defaultDraftSet } from "./defaultDraftSet";

/**
 * A row of the set editor, as typed. Reps are a range: an empty max means a
 * fixed count, the min.
 */
export type DraftSet = {
  id?: string;
  minReps: string;
  maxReps: string;
  weight: string;
};

export type ParsedDraftSets =
  | { sets: SetInput[] }
  | { error: "reps" | "range" | "weight" };

/** The stored sets as editor rows; an exercise without sets starts with the default one. */
export function toDraftSets(sets: RoutineExerciseSet[]): DraftSet[] {
  const rows = sets.length > 0 ? sets : [defaultDraftSet()];
  return rows.map((s) => ({
    ...("id" in s && s.id ? { id: s.id } : {}),
    minReps: String(s.min_reps),
    maxReps: s.max_reps !== s.min_reps ? String(s.max_reps) : "",
    weight: s.weight != null ? String(s.weight) : "",
  }));
}

/**
 * Reads the editor's rows into sets to save, or says what the first wrong row
 * got wrong. Reps must be whole numbers above zero and the max must not be
 * below the min; an empty weight means no weight.
 */
export function parseDraftSets(draft: DraftSet[]): ParsedDraftSets {
  const sets: SetInput[] = [];

  for (const row of draft) {
    const minReps = parseNumber(row.minReps, { integer: true });
    // Empty, invalid and zero all fail here.
    if (!minReps) return { error: "reps" };

    const typedMax = parseNumber(row.maxReps, { integer: true });
    // An empty max is a fixed count; invalid and zero fail.
    if (typedMax === undefined || typedMax === 0) return { error: "reps" };
    const maxReps = typedMax ?? minReps;
    if (maxReps < minReps) return { error: "range" };

    const weight = parseNumber(row.weight);
    if (weight === undefined) return { error: "weight" };

    sets.push({ id: row.id, min_reps: minReps, max_reps: maxReps, weight });
  }

  return { sets };
}
