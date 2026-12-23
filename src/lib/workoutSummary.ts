import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { exerciseHistory, groupSessions, isBodyweight, personalRecords } from "@/lib/progress";
import { durationMinutes } from "@/lib/workoutHistory";

/**
 * The summary shown after finishing a workout, computed from the same rows as
 * the Progress dashboard (`get_progress_sessions`): only work sets that were
 * done, volume as weight × reps, and records as `personalRecords` finds them.
 */

export type SummaryWorkout = {
  id: string;
  routine_id: string | null;
  started_at: string;
  finished_at: string;
  /**
   * When each set of the workout was checked, for its duration. Left out, the
   * times come from its rows (`checked_times`, or the times of its sets).
   */
  completed_times?: readonly (string | null | undefined)[];
};

export type ExerciseSummary = {
  gymbroExerciseId: string;
  name: string;
  /** Work sets done in this workout. */
  sets: number;
  bestSet: ProgressSet;
  /** Strength for weighted exercises, best set of reps for bodyweight ones, as on Progress. */
  metric: "e1rm" | "maxReps";
  /** Null when a weighted exercise was done without weight this time. */
  value: number | null;
  /** Against the latest earlier session with a value; null the first time. */
  delta: number | null;
  /** Beats every earlier session; the first session never does. */
  isRecord: boolean;
};

export type WorkoutSummary = {
  durationMinutes: number;
  volume: number;
  sets: number;
  exercises: ExerciseSummary[];
  records: ExerciseSummary[];
  /** Against the latest earlier workout of the same routine; null without one. */
  previous: { volumeDelta: number; setsDelta: number } | null;
};

const loadedVolume = (sets: ProgressSet[]) =>
  sets.reduce((sum, set) => (set.weight !== null && set.weight > 0 ? sum + set.weight * set.reps : sum), 0);

/** When the sets of the rows of one workout were checked: the list of the whole workout, or the times of its sets. */
function checkedTimes(rows: ProgressSession[]) {
  const checked = rows.find((row) => row.checked_times)?.checked_times;
  return checked ?? rows.flatMap((row) => row.sets.map((set) => set.completed_at));
}

/** Volume and sets of the rows of one workout. */
function totals(rows: ProgressSession[]) {
  const sets = rows.flatMap((row) => row.sets);
  return { volume: loadedVolume(sets), sets: sets.length };
}

function summarizeExercise(
  rows: ProgressSession[],
  session: ProgressSession,
  recordKeys: Set<string>
): ExerciseSummary {
  const history = exerciseHistory(rows, session.gymbro_exercise_id);
  const metric = isBodyweight(history) ? "maxReps" : "e1rm";
  const index = history.findIndex((point) => point.workoutId === session.workout_id);
  const point = history[index];
  const value = point[metric];
  const before = history
    .slice(0, index)
    .flatMap((earlier) => earlier[metric] ?? [])
    .pop();

  return {
    gymbroExerciseId: session.gymbro_exercise_id,
    name: session.name,
    sets: point.sets.length,
    bestSet: point.bestSet,
    metric,
    value,
    delta: value === null || before === undefined ? null : value - before,
    isRecord: recordKeys.has(`${session.workout_id}/${session.gymbro_exercise_id}`),
  };
}

function previousOfRoutine(rows: ProgressSession[], workout: SummaryWorkout, own: { volume: number; sets: number }) {
  if (workout.routine_id === null) return null;
  const finished = Date.parse(workout.finished_at);
  const earlier = rows.filter(
    (row) =>
      row.routine_id === workout.routine_id &&
      row.workout_id !== workout.id &&
      Date.parse(row.finished_at) < finished
  );
  if (earlier.length === 0) return null;

  const latest = earlier.reduce((top, row) =>
    Date.parse(row.finished_at) > Date.parse(top.finished_at) ? row : top
  ).workout_id;
  const before = totals(earlier.filter((row) => row.workout_id === latest));
  return { volumeDelta: own.volume - before.volume, setsDelta: own.sets - before.sets };
}

export function summarizeWorkout(sessions: ProgressSession[], workout: SummaryWorkout): WorkoutSummary {
  const own = sessions.filter((row) => row.workout_id === workout.id);
  const ownTotals = totals(own);
  const recordKeys = new Set(
    personalRecords(sessions)
      .filter((record) => record.workoutId === workout.id)
      .map((record) => `${record.workoutId}/${record.exerciseId}`)
  );
  const exercises = groupSessions(own).map((session) => summarizeExercise(sessions, session, recordKeys));

  return {
    durationMinutes: durationMinutes(
      workout.started_at,
      workout.finished_at,
      workout.completed_times ?? checkedTimes(own)
    ),
    volume: ownTotals.volume,
    sets: ownTotals.sets,
    exercises,
    records: exercises.filter((exercise) => exercise.isRecord),
    previous: previousOfRoutine(sessions, workout, ownTotals),
  };
}
