import type { RoutineExercise } from "./queries";

/**
 * The exercises in the order of `orderedIds`, numbered from 1. An id that
 * isn't in the list is skipped, and so is an exercise that isn't in the ids.
 */
export const reorderByIds = (
  exercises: RoutineExercise[],
  orderedIds: string[]
): RoutineExercise[] => {
  const byId = new Map(exercises.map((exercise) => [exercise.id, exercise]));
  return orderedIds
    .flatMap((id) => byId.get(id) ?? [])
    .map((exercise, index) => ({ ...exercise, position: index + 1 }));
};

/**
 * The full order to save when some exercises are hidden from the list (a delete
 * waiting for its undo to expire): `visibleOrder` with each hidden id put back at
 * its index in `allIds`. Reordering needs every id of the routine.
 */
export const withHiddenIds = (
  visibleOrder: string[],
  allIds: string[],
  hiddenIds: ReadonlySet<string>
): string[] => {
  const order = [...visibleOrder];
  allIds.forEach((id, index) => {
    if (hiddenIds.has(id)) order.splice(index, 0, id);
  });
  return order;
};
