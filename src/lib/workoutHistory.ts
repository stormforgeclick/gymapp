import type { ProgressSession } from "@/hooks/api/progress/queries";

/**
 * The numbers each row of the workout history shows. They come from the same
 * rows as the Progress dashboard (`get_progress_sessions`), so they follow its
 * rules: only work sets that were done count, and volume is weight × reps.
 */

export type WorkoutTotals = {
  /** Work sets done. */
  sets: number;
  /** Kilograms moved: weight × reps of the sets that carried a weight. */
  volume: number;
};

/** What a finished workout with nothing done counts. */
export const NO_TOTALS: WorkoutTotals = { sets: 0, volume: 0 };

const MINUTE_MS = 60 * 1000;

/** Sets and volume of each workout, by its id. A workout with nothing done has no entry. */
export function totalsByWorkout(sessions: ProgressSession[]): Map<string, WorkoutTotals> {
  const totals = new Map<string, WorkoutTotals>();
  for (const session of sessions) {
    const current = totals.get(session.workout_id) ?? NO_TOTALS;
    const volume = session.sets.reduce(
      (sum, set) => (set.weight !== null && set.weight > 0 ? sum + set.weight * set.reps : sum),
      0
    );
    totals.set(session.workout_id, {
      sets: current.sets + session.sets.length,
      volume: current.volume + volume,
    });
  }
  return totals;
}

/**
 * How long a finished workout took, in whole minutes, rounded; never negative.
 * It runs from the start to the last set checked, not to the moment "Terminar"
 * was tapped: only when no set has a time does it end at `finishedAt`.
 *
 * @param completedTimes When each set of the workout was checked; null or missing for a set without a time.
 */
export function durationMinutes(
  startedAt: string,
  finishedAt: string,
  completedTimes: readonly (string | null | undefined)[] = []
): number {
  const lastSet = completedTimes.reduce<number | null>((latest, value) => {
    const time = value ? Date.parse(value) : NaN;
    return Number.isNaN(time) || (latest !== null && latest >= time) ? latest : time;
  }, null);
  const end = lastSet ?? Date.parse(finishedAt);
  return Math.max(0, Math.round((end - Date.parse(startedAt)) / MINUTE_MS));
}
