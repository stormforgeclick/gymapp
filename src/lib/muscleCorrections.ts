import type { ExerciseMuscles } from "@/hooks/api/progress/queries";
import type { Muscle } from "@/lib/muscleLoad";

/**
 * Corrections to the public catalog's muscles, for muscle load only (the
 * catalog itself is not changed). The catalog often names the wrong primary
 * muscle (a leg press "for the glutes") or secondaries that barely work (the
 * triceps in a lateral raise). Each rule matches a family of exercises by its
 * English catalog name (`exercise_names.name_en`) and, where that is not
 * enough, by the catalog muscles it has today; a few exercises are corrected
 * by their exact name. Anything no rule is sure about stays as the catalog says.
 *
 * A correction replaces the primary muscle and the whole secondary list (an
 * unchanged primary is named again). A secondary gives SECONDARY_SET, or
 * MINOR_SECONDARY_SET when it is `minor`.
 */

export type CorrectedSecondary = { muscle: Muscle; minor?: boolean };

export type Correction = {
  /** The rule that matched, for tests and reviews. */
  rule: string;
  /** Replaces the catalog's primary muscle. */
  primary: Muscle;
  /** Replaces the catalog's secondary muscles; empty means none. */
  secondary: readonly CorrectedSecondary[];
};

type Rule = {
  correction: Correction;
  /** The exercise's name, trimmed and lower case, and its catalog muscles as they are. */
  matches: (name: string, muscles: ExerciseMuscles) => boolean;
};

const has = (name: string, pattern: RegExp) => pattern.test(name);
/** The catalog's primary muscle name, trimmed and lower case; "" without one. */
const targetOf = (muscles: ExerciseMuscles) => muscles.target?.trim().toLowerCase() ?? "";
const sameSet = (names: readonly string[], expected: readonly string[]) => {
  const set = new Set(names.map((name) => name.trim().toLowerCase()));
  return set.size === expected.length && expected.every((name) => set.has(name));
};

const LEG_PRESS = {
  rule: "legPress",
  primary: "quads",
  secondary: [{ muscle: "glutes" }, { muscle: "hamstrings", minor: true }],
} as const satisfies Correction;

/** Exercises corrected by their exact name, where no family rule fits. */
const BY_NAME: Readonly<Record<string, Correction>> = {
  // A leg press done lying on the sled, though the catalog calls it a squat.
  "sled lying squat": LEG_PRESS,
};

const RULES: readonly Rule[] = [
  {
    // Every leg press (sled, Smith, lever, one leg, wide), not the calf presses done on it.
    correction: LEG_PRESS,
    matches: (name) => has(name, /\bleg (wide )?press\b/) && !has(name, /\bcalf\b/),
  },
  {
    // Hack squats (sled, Smith, barbell), not the hack calf raises.
    correction: { rule: "hackSquat", primary: "quads", secondary: [{ muscle: "glutes" }] },
    matches: (name) => has(name, /\bhack squat\b/),
  },
  {
    // Romanian, stiff-leg and straight-leg deadlifts; not the good mornings.
    correction: {
      rule: "romanianDeadlift",
      primary: "hamstrings",
      secondary: [{ muscle: "glutes" }, { muscle: "back", minor: true }],
    },
    matches: (name) => has(name, /\b(romanian|stiff[- ]leg|straight[- ]leg) deadlift\b/),
  },
  {
    correction: { rule: "legExtension", primary: "quads", secondary: [] },
    matches: (name) => has(name, /\bleg extension\b/),
  },
  {
    // Machine and standing leg curls; the inverse (Nordic) ones keep their glutes.
    correction: { rule: "legCurl", primary: "hamstrings", secondary: [] },
    matches: (name) => has(name, /\bleg curl\b/) && !has(name, /\binverse\b/),
  },
  {
    // Hip adduction on a machine, a cable or lying; not a side plank or bridge.
    correction: { rule: "hipAdduction", primary: "adductors", secondary: [] },
    matches: (name) => has(name, /\bhip adduction\b/) && !has(name, /\b(plank|bridge)\b/),
  },
  {
    // Side lateral raises; the rear and front ones are other movements.
    correction: {
      rule: "lateralRaise",
      primary: "shoulders",
      secondary: [{ muscle: "traps", minor: true }],
    },
    matches: (name) => has(name, /\blateral raise\b/) && !has(name, /\b(rear|front)\b/),
  },
  {
    // Triceps isolation: extensions, pushdowns, kickbacks, skull crushers,
    // French presses. Not when combined with a lunge, a bench press or a dip.
    correction: { rule: "tricepsIsolation", primary: "triceps", secondary: [] },
    matches: (name, muscles) =>
      targetOf(muscles) === "triceps" &&
      has(name, /\b(extension|push ?down|kick ?backs?|skull ?crusher|french press)\b/) &&
      !has(name, /\b(lunge|bench press|dips?|push-?up)\b/),
  },
  {
    // Biceps curls with the palms up: the forearms only hold. Hammer, reverse,
    // Zottman and neutral-grip curls keep the forearms at half a set, and a
    // curl inside another movement stays as the catalog says.
    correction: {
      rule: "bicepsCurl",
      primary: "biceps",
      secondary: [{ muscle: "forearms", minor: true }],
    },
    matches: (name, muscles) =>
      targetOf(muscles) === "biceps" &&
      sameSet(muscles.secondary, ["forearms"]) &&
      has(name, /\bcurls?\b/) &&
      !has(name, /\b(hammer|reverse|revers|zottman|neutral|wrist|squat|squatting|lunge|press|pulldown)\b/),
  },
  {
    // Pulldowns and rows the catalog gives to the back with the biceps and
    // forearms: the forearms only grip. Upright and rear-delt rows, straight-arm
    // pulldowns and rows with other muscles stay as the catalog says.
    correction: {
      rule: "backPull",
      primary: "back",
      secondary: [{ muscle: "biceps" }, { muscle: "forearms", minor: true }],
    },
    matches: (name, muscles) =>
      ["lats", "upper back"].includes(targetOf(muscles)) &&
      sameSet(muscles.secondary, ["biceps", "forearms"]) &&
      has(name, /\b(rows?|pull ?downs?|pull-down)\b/) &&
      !has(name, /\b(upright|rear delt|straight arm|squat)\b/),
  },
];

/** The correction for a catalog exercise, by its English name; null when it stays as the catalog says. */
export function correctionFor(muscles: ExerciseMuscles): Correction | null {
  const name = muscles.name?.trim().toLowerCase();
  if (!name) return null;
  const exact = BY_NAME[name];
  if (exact) return exact;
  return RULES.find((rule) => rule.matches(name, muscles))?.correction ?? null;
}
