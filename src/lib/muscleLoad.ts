import type { ExerciseMuscles, ProgressSession } from "@/hooks/api/progress/queries";
import { correctionFor } from "@/lib/muscleCorrections";
import { workoutDays } from "@/lib/progress";

/**
 * How much each muscle was trained, from the sets Progress already reads
 * (`get_progress_sessions`: checked, with reps > 0). It is an estimate from the
 * logged sets, not a diagnosis.
 *
 * - A set gives its exercise's primary muscle 1 and each distinct secondary
 *   muscle 0.5 (0.25 when a correction marks it minor); a secondary that is the
 *   primary muscle adds nothing. This week's sets are split into direct (as
 *   primary) and indirect (as secondary).
 * - The catalog's muscles are corrected first, by the exercise's English name
 *   (`correctionFor` in `muscleCorrections`).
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
  /** Sets in the last 7 × 24 h; halves come from secondary muscles. */
  weeklySets: number;
  /** The part of weeklySets from sets where it is the primary muscle. */
  directSets: number;
  /** The part of weeklySets from sets where it is a secondary muscle; direct + indirect = weekly. */
  indirectSets: number;
  volumeState: VolumeState;
  /** Hours from the muscle's last set to now. */
  hoursSinceLast: number;
  /** The last set was less than RECOVERY_HOURS ago. */
  recovering: boolean;
  /** This week is above SPIKE_RATIO times the average of the SPIKE_WEEKS before. */
  spike: boolean;
};

export type MuscleLoadResult = {
  /** The muscles trained in the last SHOWN_DAYS days, the most weekly sets first. */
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
/** How many 7-day windows before this one make the average. */
export const SPIKE_WEEKS = 4;
/** Muscles with a set in this many days are listed. */
export const SHOWN_DAYS = 28;
/** What one set gives its primary muscle, each secondary one, and each minor secondary one. */
export const PRIMARY_SET = 1;
export const SECONDARY_SET = 0.5;
export const MINOR_SECONDARY_SET = 0.25;

const HOUR_MS = 60 * 60 * 1000;
const WEEK_MS = 7 * 24 * HOUR_MS;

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
 * What one set of the exercise gives each muscle, the primary first, after its
 * correction (`correctionFor`), and the catalog names it used that fold into
 * no muscle.
 */
function sharesOf(exercise: ExerciseMuscles): { shares: MuscleShare[]; unknown: string[] } {
  const correction = correctionFor(exercise);
  const unknown: string[] = [];
  const fold = (name: string) => {
    const muscle = muscleForName(name);
    if (muscle === null) unknown.push(name);
    return muscle;
  };

  const primary = correction ? correction.primary : exercise.target ? fold(exercise.target) : null;
  const secondary = correction
    ? correction.secondary.map(({ muscle, minor }) => ({
        muscle,
        amount: minor ? MINOR_SECONDARY_SET : SECONDARY_SET,
      }))
    : exercise.secondary.flatMap((name) => {
        const muscle = fold(name);
        return muscle ? [{ muscle, amount: SECONDARY_SET }] : [];
      });

  const shares: MuscleShare[] = primary ? [{ muscle: primary, amount: PRIMARY_SET, primary: true }] : [];
  // A secondary that is the primary muscle, or one already there, adds nothing.
  for (const { muscle, amount } of secondary) {
    if (!shares.some((share) => share.muscle === muscle)) shares.push({ muscle, amount, primary: false });
  }
  return { shares, unknown };
}

/** What one set of the exercise gives each muscle, the primary first, after its correction. */
export function muscleShares(exercise: ExerciseMuscles): MuscleShare[] {
  return sharesOf(exercise).shares;
}

/** Sets per 7-day window (0 is this week), this week's direct part, and the last set's time. */
type Tally = { windows: number[]; direct: number; last: number };

/** When a set counts: when it was checked, or its workout's day when it has no time. */
const setTime = (completedAt: string | null | undefined, workoutDay: Date) =>
  completedAt ? new Date(completedAt).getTime() : workoutDay.getTime();

/**
 * The exercises with a counted set in the windows the load looks at (this week
 * and the SPIKE_WEEKS before), once each, in the order they first appear: the
 * only ones whose muscles are needed.
 */
export function loadExerciseIds(rows: ProgressSession[], now: Date): string[] {
  const days = workoutDays(rows);
  const since = now.getTime() - (SPIKE_WEEKS + 1) * WEEK_MS;
  const ids = new Set<string>();
  for (const row of rows) {
    const day = days.get(row.workout_id) as Date;
    if (row.sets.some((set) => set.reps > 0 && setTime(set.completed_at, day) > since)) {
      ids.add(row.gymbro_exercise_id);
    }
  }
  return [...ids];
}

export function muscleLoad(
  rows: ProgressSession[],
  exercises: Readonly<Record<string, ExerciseMuscles>>,
  now: Date
): MuscleLoadResult {
  const days = workoutDays(rows);
  const tallies = new Map<Muscle, Tally>();
  const ignored: Record<string, number> = {};
  const nowMs = now.getTime();

  for (const row of rows) {
    const muscles = exercises[row.gymbro_exercise_id];
    if (!muscles) continue;

    const { shares, unknown } = sharesOf(muscles);

    for (const set of row.sets) {
      if (!(set.reps > 0)) continue;
      for (const name of unknown) ignored[name] = (ignored[name] ?? 0) + 1;

      const at = setTime(set.completed_at, days.get(row.workout_id) as Date);
      // A set from a clock ahead of this one counts as now.
      const window = Math.floor(Math.max(0, nowMs - at) / WEEK_MS);

      for (const { muscle, amount, primary } of shares) {
        const tally = tallies.get(muscle) ?? { windows: [], direct: 0, last: -Infinity };
        tally.windows[window] = (tally.windows[window] ?? 0) + amount;
        // Each muscle has one share, so the primary one is its direct part.
        if (window === 0 && primary) tally.direct += amount;
        tally.last = Math.max(tally.last, at);
        tallies.set(muscle, tally);
      }
    }
  }

  const shownSince = nowMs - SHOWN_DAYS * 24 * HOUR_MS;
  const loads = [...tallies]
    .filter(([, tally]) => tally.last > shownSince)
    .map(([muscle, { windows, direct, last }]): MuscleLoad => {
      const weeklySets = windows[0] ?? 0;
      let before = 0;
      for (let week = 1; week <= SPIKE_WEEKS; week += 1) before += windows[week] ?? 0;
      const average = before / SPIKE_WEEKS;
      const hoursSinceLast = Math.max(0, nowMs - last) / HOUR_MS;
      return {
        muscle,
        weeklySets,
        directSets: direct,
        indirectSets: weeklySets - direct,
        volumeState: volumeState(weeklySets),
        hoursSinceLast,
        recovering: hoursSinceLast < RECOVERY_HOURS,
        spike: average > 0 && weeklySets > SPIKE_RATIO * average,
      };
    })
    .sort((a, b) => b.weeklySets - a.weeklySets);

  return { muscles: loads, ignored };
}
