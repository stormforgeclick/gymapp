import type { ExerciseMuscles, ProgressSession } from "@/hooks/api/progress/queries";
import { workoutDays } from "@/lib/progress";
import { weeksBetween } from "@/lib/weeks";

/**
 * How much each muscle was trained, from the sets Progress already reads
 * (`get_progress_sessions`: checked, with reps > 0). It is an estimate from the
 * logged sets, not a diagnosis.
 *
 * - A set gives its exercise's primary muscle 1 and each distinct secondary
 *   muscle its weight from the database (0.5, or 0.25 for a minor one); a
 *   secondary that is the primary muscle adds nothing. The week's sets are
 *   split into direct (as primary) and indirect (as secondary).
 * - Weeks are calendar weeks, Monday 00:00 to the next Monday 00:00 on the
 *   phone's clock (`startOfWeek`, safe across clock changes): the current one
 *   runs from this Monday 00:00 to now. Any past week can be shown, recomputed
 *   from today's data; recovery is in real hours and only for the current week.
 * - The muscles come already corrected from the database (the view
 *   `exercise_muscles`, see `getExerciseMuscles`); this module only counts. An
 *   exercise that doesn't count (a correction with no target: stretches,
 *   mobility) comes with no target and no secondaries, so it adds nothing.
 * - A set counts when it was checked (`completed_at`), or on its workout's day
 *   (`workoutDays`) when it has no time. Everything uses the phone's clock.
 * - The catalog names (targets and muscle_groups, in English) fold into thirteen
 *   muscles; any other name is left out and counted in `ignored`.
 */

export type Muscle =
  | "chest"
  | "back"
  | "shoulders"
  | "biceps"
  | "triceps"
  | "forearms"
  | "abs"
  | "quads"
  | "hamstrings"
  | "glutes"
  | "adductors"
  | "calves"
  | "traps";

export type VolumeState = "low" | "inRange" | "high";

export type MuscleLoad = {
  muscle: Muscle;
  /** Sets in the shown calendar week (up to now for the current one); halves come from secondary muscles. */
  weeklySets: number;
  /** The part of weeklySets from sets where it is the primary muscle. */
  directSets: number;
  /** The part of weeklySets from sets where it is a secondary muscle; direct + indirect = weekly. */
  indirectSets: number;
  volumeState: VolumeState;
  /** Hours from the muscle's last set to now. */
  hoursSinceLast: number;
  /** The last set was less than RECOVERY_HOURS ago; only in the current week. */
  recovering: boolean;
  /** The week is above SPIKE_RATIO times the average of the SPIKE_WEEKS calendar weeks before it. */
  spike: boolean;
};

export type MuscleLoadResult = {
  /**
   * The current week: the muscles trained in the last SHOWN_DAYS days (so one at
   * 0 sets still shows on Monday). A past week: the muscles trained that week.
   * The most weekly sets first.
   */
  muscles: MuscleLoad[];
  /** Names left out (unknown, or the cardiovascular system), with how many sets carried them. */
  ignored: Record<string, number>;
};

/** Sets per week below this are "low"; from here up to VOLUME_HIGH, in range. */
export const VOLUME_LOW = 10;
/** Sets per week above this are "high". */
export const VOLUME_HIGH = 20;
/** A muscle trained less than this many hours ago is still recovering. */
export const RECOVERY_HOURS = 48;
/** A week above this many times the average of the weeks before is a spike. */
export const SPIKE_RATIO = 1.5;
/** How many calendar weeks before the shown one make the average. */
export const SPIKE_WEEKS = 4;
/** In the current week, muscles with a set in this many days are listed. */
export const SHOWN_DAYS = 28;
/** What one set gives its primary muscle; each secondary one gets its weight from the database. */
export const PRIMARY_SET = 1;

const HOUR_MS = 60 * 60 * 1000;

/**
 * The catalog names, English and lower case, folded into the thirteen muscles.
 * Both tables are covered: `targets` (pectorals, delts, quads, traps, abs…) and
 * `muscle_groups` (chest, shoulders, quadriceps, trapezius, abdominals…). Null
 * is left out on purpose.
 */
export const MUSCLE_BY_NAME: Readonly<Record<string, Muscle | null>> = {
  pectorals: "chest",
  chest: "chest",
  "serratus anterior": "chest",

  lats: "back",
  "latissimus dorsi": "back",
  "upper back": "back",
  rhomboids: "back",
  "lower back": "back",
  spine: "back",

  delts: "shoulders",
  deltoids: "shoulders",
  shoulders: "shoulders",
  "rotator cuff": "shoulders",

  biceps: "biceps",
  triceps: "triceps",

  forearms: "forearms",
  "wrist flexors": "forearms",
  "wrist extensors": "forearms",
  wrists: "forearms",
  hands: "forearms",

  abs: "abs",
  abdominals: "abs",
  core: "abs",
  obliques: "abs",
  "hip flexors": "abs",

  quads: "quads",
  quadriceps: "quads",

  hamstrings: "hamstrings",

  glutes: "glutes",
  abductors: "glutes",

  adductors: "adductors",

  calves: "calves",
  soleus: "calves",
  ankles: "calves",
  "ankle stabilizers": "calves",

  traps: "traps",
  trapezius: "traps",
  "levator scapulae": "traps",

  "cardiovascular system": null,
};

/** The muscle a catalog name belongs to; null when it is left out or unknown. */
export function muscleForName(name: string): Muscle | null {
  return MUSCLE_BY_NAME[name.trim().toLowerCase()] ?? null;
}

/** Low below VOLUME_LOW, in range up to VOLUME_HIGH (both included), high above. */
export function volumeState(weeklySets: number): VolumeState {
  if (weeklySets < VOLUME_LOW) return "low";
  if (weeklySets > VOLUME_HIGH) return "high";
  return "inRange";
}

/** What one set of an exercise gives one muscle; `primary` marks its direct part. */
export type MuscleShare = { muscle: Muscle; amount: number; primary: boolean };

/**
 * What one set of the exercise gives each muscle, the primary first, and the
 * catalog names it used that fold into no muscle.
 */
function sharesOf(exercise: ExerciseMuscles): { shares: MuscleShare[]; unknown: string[] } {
  const unknown: string[] = [];
  const fold = (name: string) => {
    const muscle = muscleForName(name);
    if (muscle === null) unknown.push(name);
    return muscle;
  };

  const primary = exercise.target ? fold(exercise.target) : null;
  const secondary = exercise.secondary.flatMap(({ muscle: name, weight }) => {
    const muscle = fold(name);
    return muscle ? [{ muscle, amount: weight }] : [];
  });

  const shares: MuscleShare[] = primary ? [{ muscle: primary, amount: PRIMARY_SET, primary: true }] : [];
  // A secondary that is the primary muscle, or one already there (the first weight wins), adds nothing.
  for (const { muscle, amount } of secondary) {
    if (!shares.some((share) => share.muscle === muscle)) shares.push({ muscle, amount, primary: false });
  }
  return { shares, unknown };
}

/** Sets per calendar week (0 is the shown week, 1 the one before…), its direct part, and the last set's time. */
type Tally = { windows: number[]; direct: number; last: number };

/**
 * When a set counts: when it was checked, or its workout's day when it has no
 * time. A set from a clock ahead of this one counts as now.
 */
const setTime = (completedAt: string | null | undefined, workoutDay: Date, nowMs: number) =>
  Math.min(completedAt ? new Date(completedAt).getTime() : workoutDay.getTime(), nowMs);

/** How many calendar weeks before the shown week the moment is: 0 in it, negative after it. */
const weeksBefore = (at: number, week: Date) => weeksBetween(new Date(at), week);

/**
 * The exercises with a counted set in the weeks the load looks at (the week of
 * `week`, the current one by default, and the SPIKE_WEEKS calendar weeks
 * before), once each, in the order they first appear: the only ones whose
 * muscles are needed.
 */
export function loadExerciseIds(rows: ProgressSession[], now: Date, week: Date = now): string[] {
  const days = workoutDays(rows);
  const nowMs = now.getTime();
  const inWindow = (at: number) => {
    const before = weeksBefore(at, week);
    return before >= 0 && before <= SPIKE_WEEKS;
  };
  const ids = new Set<string>();
  for (const row of rows) {
    const day = days.get(row.workout_id) as Date;
    if (row.sets.some((set) => set.reps > 0 && inWindow(setTime(set.completed_at, day, nowMs)))) {
      ids.add(row.gymbro_exercise_id);
    }
  }
  return [...ids];
}

/**
 * The load of the week `week` is in (any moment of it; the current week by
 * default), counted at `now`.
 */
export function muscleLoad(
  rows: ProgressSession[],
  exercises: Readonly<Record<string, ExerciseMuscles>>,
  now: Date,
  week: Date = now
): MuscleLoadResult {
  const days = workoutDays(rows);
  const tallies = new Map<Muscle, Tally>();
  const ignored: Record<string, number> = {};
  const nowMs = now.getTime();
  const current = weeksBetween(week, now) === 0;

  for (const row of rows) {
    const muscles = exercises[row.gymbro_exercise_id];
    if (!muscles) continue;

    const { shares, unknown } = sharesOf(muscles);

    for (const set of row.sets) {
      if (!(set.reps > 0)) continue;
      for (const name of unknown) ignored[name] = (ignored[name] ?? 0) + 1;

      const at = setTime(set.completed_at, days.get(row.workout_id) as Date, nowMs);
      // Negative for a set after the shown week: it only counts for recovery.
      const before = weeksBefore(at, week);

      for (const { muscle, amount, primary } of shares) {
        const tally = tallies.get(muscle) ?? { windows: [], direct: 0, last: -Infinity };
        if (before >= 0) tally.windows[before] = (tally.windows[before] ?? 0) + amount;
        // Each muscle has one share, so the primary one is its direct part.
        if (before === 0 && primary) tally.direct += amount;
        tally.last = Math.max(tally.last, at);
        tallies.set(muscle, tally);
      }
    }
  }

  const shownSince = nowMs - SHOWN_DAYS * 24 * HOUR_MS;
  const loads = [...tallies]
    .filter(([, tally]) => (current ? tally.last > shownSince : (tally.windows[0] ?? 0) > 0))
    .map(([muscle, { windows, direct, last }]): MuscleLoad => {
      const weeklySets = windows[0] ?? 0;
      let before = 0;
      for (let week = 1; week <= SPIKE_WEEKS; week += 1) before += windows[week] ?? 0;
      const average = before / SPIKE_WEEKS;
      const hoursSinceLast = (nowMs - last) / HOUR_MS;
      return {
        muscle,
        weeklySets,
        directSets: direct,
        indirectSets: weeklySets - direct,
        volumeState: volumeState(weeklySets),
        hoursSinceLast,
        recovering: current && hoursSinceLast < RECOVERY_HOURS,
        spike: average > 0 && weeklySets > SPIKE_RATIO * average,
      };
    })
    .sort((a, b) => b.weeklySets - a.weeklySets);

  return { muscles: loads, ignored };
}
