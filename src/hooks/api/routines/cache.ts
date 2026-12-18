import type { Routine } from "./queries";

/**
 * The user's routines (every split, as get_routines gives them) with those of
 * `splitId` in the order of `orderedIds`, each taking one of the places the
 * split's routines had, so the other splits' routines stay where they were.
 * The list is returned as it is when the ids are not exactly the split's routines.
 */
export const reorderSplitRoutines = (
  routines: Routine[],
  splitId: string,
  orderedIds: string[]
): Routine[] => {
  const inSplit = new Map(
    routines.filter((routine) => routine.split_id === splitId).map((routine) => [routine.id, routine])
  );
  if (
    orderedIds.length !== inSplit.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((id) => !inSplit.has(id))
  ) {
    return routines;
  }
  let next = 0;
  return routines.map((routine) =>
    routine.split_id === splitId ? (inSplit.get(orderedIds[next++]) ?? routine) : routine
  );
};
