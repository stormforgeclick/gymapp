import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { workoutDay } from "@/lib/workoutDay";

/**
 * What the Progress dashboard shows is computed here, from the rows of
 * `get_progress_sessions`: one row per finished workout and exercise, each with
 * the sets that were really done (so every row has at least one set).
 *
 * A workout counts on its day (`workoutDay`): the local day most of its sets
 * were checked (every checked set, also those with no reps, which count for
 * nothing else), or the day it was started when its sets have no time. The week,
 * the streak, the weekly counts and the points of the chart all use it.
 */

export type Metric = "e1rm" | "maxWeight" | "volume" | "maxReps" | "totalReps";
export type Range = "1m" | "3m" | "1y" | "all";

/** One exercise in one workout, summed up. The weight figures are null when no set carried weight. */
export type HistoryPoint = {
  workoutId: string;
  date: Date;
  /** Estimated one-rep max of the session: its best set. */
  e1rm: number | null;
  maxWeight: number | null;
  /** Sum of weight x reps. */
  volume: number | null;
  maxReps: number;
  totalReps: number;
  /** The set that best represents the session: top estimated 1RM, or most reps without weight. */
  bestSet: ProgressSet;
  /** Every set done in the session, in order. */
  sets: ProgressSet[];
};

export type SeriesPoint = { date: Date; value: number; point: HistoryPoint };

export type PersonalRecord = {
  exerciseId: string;
  name: string;
  workoutId: string;
  date: Date;
  /** Strength for weighted exercises, best set of reps for bodyweight ones. */
  metric: "e1rm" | "maxReps";
  value: number;
  /** The best value before this record. */
  previous: number;
  bestSet: ProgressSet;
};

export type Trend = "up" | "down" | "flat";

export type TrainedExercise = {
  exerciseId: string;
  name: string;
  muscleGroup: string | null;
  sessions: number;
  lastDate: Date;
  metric: "e1rm" | "maxReps";
  /** The latest value of `metric`. */
  lastValue: number;
  /** Last session against the one before; null with a single session. */
  trend: Trend | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_DAYS = 90;

/** Epley: the weight plus a thirtieth of it per rep. A single rep is the weight itself. */
export function estimateOneRepMax(weight: number, reps: number): number {
  if (weight <= 0 || reps <= 0) return 0;
  if (reps === 1) return weight;
  return weight * (1 + reps / 30);
}

type LoadedSet = { weight: number; reps: number };

const isLoaded = (set: ProgressSet): set is LoadedSet => set.weight !== null && set.weight > 0;
const oneRepMax = (set: LoadedSet) => estimateOneRepMax(set.weight, set.reps);

/** Joins the rows of one exercise done more than once in a workout, so it counts as one session. */
export function groupSessions(rows: ProgressSession[]): ProgressSession[] {
  const grouped = new Map<string, ProgressSession>();
  for (const row of rows) {
    const key = `${row.workout_id}/${row.gymbro_exercise_id}`;
    const existing = grouped.get(key);
    if (existing) existing.sets = [...existing.sets, ...row.sets];
    else grouped.set(key, { ...row, sets: [...row.sets] });
  }
  return [...grouped.values()];
}

/**
 * The day of each workout, by its id, from every checked set of the workout
 * (`checked_times`, with or without reps, as History and the detail do): the
 * local day most of them were checked, or the day it was started. Rows without
 * that list (a database before it) use the times of the sets that count.
 */
export function workoutDays(rows: ProgressSession[]): Map<string, Date> {
  type Times = (string | null | undefined)[];
  const workouts = new Map<string, { startedAt: string; checked: Times | null; times: Times }>();
  for (const row of rows) {
    const workout = workouts.get(row.workout_id);
    const times = row.sets.map((set) => set.completed_at);
    // Every row of a workout carries the same list of the whole workout.
    const checked = row.checked_times ?? null;
    if (workout) {
      workout.times.push(...times);
      workout.checked ??= checked;
    } else workouts.set(row.workout_id, { startedAt: row.started_at, checked, times });
  }
  return new Map(
    [...workouts].map(([id, { startedAt, checked, times }]) => [
      id,
      workoutDay(startedAt, checked ?? times),
    ])
  );
}

/** The day of a session's workout; `days` comes from rows that include it. */
const dayOfWorkout = (days: Map<string, Date>, session: ProgressSession) =>
  days.get(session.workout_id) as Date;

/**
 * The date of every finished workout that has something done in it, oldest first.
 * A workout counts on its day (`workoutDay`): one started late at night and
 * done mostly after midnight counts on the next day, and one finished the next
 * day (a set logged late) still belongs to the day it was trained.
 */
export function workoutDates(rows: ProgressSession[]): Date[] {
  return [...workoutDays(rows).values()].sort((a, b) => a.getTime() - b.getTime());
}

function toPoint(session: ProgressSession, date: Date): HistoryPoint {
  const loaded = session.sets.filter(isLoaded);
  const best = <T extends ProgressSet>(sets: T[], score: (set: T) => number): T =>
    sets.reduce((top, set) => (score(set) > score(top) ? set : top));
  const strongest = loaded.length > 0 ? best(loaded, oneRepMax) : null;

  return {
    workoutId: session.workout_id,
    date,
    e1rm: strongest ? oneRepMax(strongest) : null,
    maxWeight: strongest ? Math.max(...loaded.map((set) => set.weight)) : null,
    volume: strongest ? loaded.reduce((sum, set) => sum + set.weight * set.reps, 0) : null,
    maxReps: Math.max(...session.sets.map((set) => set.reps)),
    totalReps: session.sets.reduce((sum, set) => sum + set.reps, 0),
    bestSet: strongest ?? best(session.sets, (set) => set.reps),
    sets: session.sets,
  };
}

/**
 * Every session of one exercise, oldest first, each on the day of its workout
 * (worked out from every exercise of the workout, so give it all the rows).
 */
export function exerciseHistory(rows: ProgressSession[], exerciseId: string): HistoryPoint[] {
  const days = workoutDays(rows);
  return groupSessions(rows.filter((row) => row.gymbro_exercise_id === exerciseId))
    .map((session) => toPoint(session, dayOfWorkout(days, session)))
    .sort((a, b) => a.date.getTime() - b.date.getTime());
}

/** True when no session of the exercise ever carried weight (pull-ups, push-ups). */
export function isBodyweight(history: HistoryPoint[]): boolean {
  return history.length > 0 && history.every((point) => point.maxWeight === null);
}

/** The figures worth charting for this exercise, in the order they are offered. */
export function metricsFor(history: HistoryPoint[]): Metric[] {
  return isBodyweight(history) ? ["maxReps", "totalReps"] : ["e1rm", "maxWeight", "volume"];
}

function rangeStart(range: Range, now: Date): Date | null {
  if (range === "all") return null;
  const start = new Date(now);
  start.setMonth(start.getMonth() - (range === "1m" ? 1 : range === "3m" ? 3 : 12));
  return start;
}

/** The values of one metric inside the range, oldest first; sessions without a value for it are skipped. */
export function metricSeries(
  history: HistoryPoint[],
  metric: Metric,
  range: Range,
  now: Date
): SeriesPoint[] {
  const start = rangeStart(range, now);
  return history.flatMap((point) => {
    const value = point[metric];
    if (value === null || (start && point.date < start)) return [];
    return [{ date: point.date, value, point }];
  });
}

/** How much the figure changed over the series: last minus first. Null with fewer than two points. */
export function rangeDelta(series: { value: number }[]): number | null {
  if (series.length < 2) return null;
  return series[series.length - 1].value - series[0].value;
}

/**
 * Sessions that beat every earlier one of the same exercise, newest first. The
 * first session of an exercise is never a record: there is nothing to beat.
 */
export function personalRecords(rows: ProgressSession[]): PersonalRecord[] {
  const grouped = groupSessions(rows);
  const names = new Map(grouped.map((session) => [session.gymbro_exercise_id, session.name]));
  const records: PersonalRecord[] = [];

  for (const [exerciseId, name] of names) {
    const history = exerciseHistory(grouped, exerciseId);
    const metric = isBodyweight(history) ? "maxReps" : "e1rm";
    let best: number | null = null;

    for (const point of history) {
      const value = point[metric];
      if (value === null) continue;
      if (best !== null && value > best) {
        records.push({
          exerciseId,
          name,
          workoutId: point.workoutId,
          date: point.date,
          metric,
          value,
          previous: best,
          bestSet: point.bestSet,
        });
      }
      best = best === null ? value : Math.max(best, value);
    }
  }

  return records.sort((a, b) => b.date.getTime() - a.date.getTime());
}

export function recentRecords(records: PersonalRecord[], now: Date, days = 30): PersonalRecord[] {
  const since = now.getTime() - days * DAY_MS;
  return records.filter((record) => record.date.getTime() >= since);
}

/** Every exercise the person has trained, the most recent first: what the picker lists. */
export function trainedExercises(rows: ProgressSession[]): TrainedExercise[] {
  const grouped = groupSessions(rows);
  const latest = new Map(grouped.map((session) => [session.gymbro_exercise_id, session]));

  const exercises = [...latest].map(([exerciseId, session]) => {
    const history = exerciseHistory(grouped, exerciseId);
    const metric = isBodyweight(history) ? "maxReps" : "e1rm";
    const values = history.flatMap((point) => point[metric] ?? []);
    const lastValue = values[values.length - 1];
    const before = values[values.length - 2];

    return {
      exerciseId,
      name: session.name,
      muscleGroup: session.muscle_group,
      sessions: history.length,
      lastDate: history[history.length - 1].date,
      metric,
      lastValue,
      trend: values.length < 2 ? null : lastValue > before ? "up" : lastValue < before ? "down" : "flat",
    } satisfies TrainedExercise;
  });

  return exercises.sort((a, b) => b.lastDate.getTime() - a.lastDate.getTime());
}

/**
 * The exercise the dashboard opens on: the one trained most often in the last
 * 90 days, the most recent among ties. When nothing is recent, the one trained
 * last. Each session counts on the day of its workout. Null when nothing was
 * ever trained.
 */
export function defaultExercise(rows: ProgressSession[], now: Date): string | null {
  const since = now.getTime() - RECENT_DAYS * DAY_MS;
  const grouped = groupSessions(rows);
  const days = workoutDays(rows);
  const stats = new Map<string, { recent: number; last: number }>();

  for (const session of grouped) {
    const time = dayOfWorkout(days, session).getTime();
    const stat = stats.get(session.gymbro_exercise_id) ?? { recent: 0, last: 0 };
    stats.set(session.gymbro_exercise_id, {
      recent: stat.recent + (time >= since ? 1 : 0),
      last: Math.max(stat.last, time),
    });
  }

  let chosen: string | null = null;
  let chosenStat = { recent: -1, last: -1 };
  for (const [exerciseId, stat] of stats) {
    if (stat.recent > chosenStat.recent || (stat.recent === chosenStat.recent && stat.last > chosenStat.last)) {
      chosen = exerciseId;
      chosenStat = stat;
    }
  }
  return chosen;
}
