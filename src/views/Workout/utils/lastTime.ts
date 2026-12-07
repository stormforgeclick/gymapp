import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { formatSet } from "@/views/Progress/utils/formatMetric";

/** What one set did last time: the weight (null without one) and the reps. */
export type LastTimeSet = ProgressSet;

/**
 * The done work sets of the latest finished workout with the exercise, in any
 * routine, or null when it was never done. When that workout has the exercise
 * twice, the later row wins.
 */
export function lastSessionSets(
  sessions: ProgressSession[],
  gymbroExerciseId: string
): LastTimeSet[] | null {
  let latest: ProgressSession | null = null;
  for (const session of sessions) {
    if (session.gymbro_exercise_id !== gymbroExerciseId) continue;
    if (!latest || Date.parse(session.finished_at) >= Date.parse(latest.finished_at)) {
      latest = session;
    }
  }
  return latest ? latest.sets : null;
}

/**
 * Last time's set for each of today's sets: the n-th set that is not a warm-up
 * gets the n-th set of last time. Warm-ups and sets beyond last time get null.
 */
export function pairWithLastTime(
  sets: WorkoutSet[],
  lastSets: LastTimeSet[] | null
): (LastTimeSet | null)[] {
  let count = 0;
  return sets.map((set) => {
    if (set.set_type === "warmup") return null;
    return lastSets?.[count++] ?? null;
  });
}

/** "80×8", or "×12" when last time carried no weight; written like Progress writes sets. */
export const formatLastTime = (ref: LastTimeSet, locale: string): string =>
  formatSet(ref, locale);
