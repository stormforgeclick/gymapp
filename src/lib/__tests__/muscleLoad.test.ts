import { runInThisContext } from "vm";

import type { ExerciseMuscles, ProgressSet } from "@/hooks/api/progress/queries";
import {
  MUSCLE_BY_NAME,
  RECOVERY_HOURS,
  SPIKE_RATIO,
  VOLUME_HIGH,
  VOLUME_LOW,
  loadExerciseIds,
  muscleForName,
  muscleLoad,
  type MuscleLoad,
} from "@/lib/muscleLoad";
import { makeProgressSession } from "@/test-utils/factories";

// Sunday 29 Nov 2026 at noon, on the phone's clock.
const now = new Date(2026, 10, 29, 12);
const HOUR = 60 * 60 * 1000;
const hoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR).toISOString();
const daysAgo = (days: number) => hoursAgo(days * 24);
/** A moment on the phone's clock, as the database sends it. Build it inside a test so the time zone applies. */
const local = (year: number, month: number, day: number, hour: number, minute = 0) =>
  new Date(year, month - 1, day, hour, minute).toISOString();

/**
 * Runs the tests of the block in a time zone with clock changes, then puts the
 * machine's back. Jest hands tests a copy of the environment variables, so the
 * zone is set on Node's own process, which the engine's clock reads.
 */
const inMadrid = () => {
  const nodeProcess = runInThisContext("process") as NodeJS.Process;
  const variables = nodeProcess["env"];
  const previous = variables["TZ"];
  beforeAll(() => {
    variables["TZ"] = "Europe/Madrid";
  });
  afterAll(() => {
    if (previous === undefined) delete variables["TZ"];
    else variables["TZ"] = previous;
  });
};

const counted = (count: number, completedAt: string | null): ProgressSet[] =>
  Array.from({ length: count }, () => ({ weight: 60, reps: 10, completed_at: completedAt }));

let workoutCount = 0;
/** One exercise of one workout, its sets all checked at `completedAt`. */
const row = (exercise: string, count: number, completedAt: string | null, startedAt = completedAt) => {
  workoutCount += 1;
  return makeProgressSession({
    workout_id: `w-${workoutCount}`,
    gymbro_exercise_id: exercise,
    started_at: startedAt ?? daysAgo(100),
    finished_at: startedAt ?? daysAgo(100),
    sets: counted(count, completedAt),
    checked_times: completedAt ? Array.from({ length: count }, () => completedAt) : [],
  });
};

/** Secondary muscles as the view returns them for an uncorrected exercise: 0.5 each. */
const half = (...muscles: string[]) => muscles.map((muscle) => ({ muscle, weight: 0.5 }));

const exercises: Record<string, ExerciseMuscles> = {
  // Chest press: "chest" is the same muscle as "pectorals", so it adds nothing.
  bench: { target: "pectorals", secondary: half("shoulders", "triceps", "chest") },
  // Two secondaries that are the same muscle count once.
  press: { target: "delts", secondary: half("deltoids", "shoulders", "traps") },
  curl: { target: "biceps", secondary: [] },
  squat: { target: "quads", secondary: half("glutes") },
  // Its secondary adds half a set to the biceps.
  row: { target: "lats", secondary: half("biceps") },
  cardio: { target: "cardiovascular system", secondary: half("tail") },
};

const byMuscle = (loads: MuscleLoad[]) => Object.fromEntries(loads.map((load) => [load.muscle, load]));

describe("muscleForName", () => {
  // Every name in the catalog (targets and muscle_groups of the local database and seeds).
  const catalog = [
    "abdominals", "abductors", "abs", "adductors", "ankle stabilizers", "ankles", "biceps",
    "calves", "chest", "core", "deltoids", "delts", "forearms", "glutes", "hamstrings", "hands",
    "hip flexors", "latissimus dorsi", "lats", "levator scapulae", "lower back", "obliques",
    "pectorals", "quadriceps", "quads", "rhomboids", "rotator cuff", "serratus anterior",
    "shoulders", "soleus", "spine", "trapezius", "traps", "triceps", "upper back",
    "wrist extensors", "wrist flexors", "wrists",
  ];

  it.each(catalog)("maps %p to one of the thirteen muscles", (name) => {
    expect(muscleForName(name)).toEqual(expect.any(String));
  });

  it("folds the names the two tables share into the same muscle", () => {
    expect(muscleForName("traps")).toBe("traps");
    expect(muscleForName("trapezius")).toBe("traps");
    expect(muscleForName("quads")).toBe(muscleForName("quadriceps"));
    expect(muscleForName("delts")).toBe(muscleForName("shoulders"));
    expect(muscleForName("abs")).toBe(muscleForName("abdominals"));
    expect(muscleForName("lats")).toBe("back");
    expect(muscleForName("upper back")).toBe("back");
    expect(muscleForName("rhomboids")).toBe("back");
    expect(muscleForName("lower back")).toBe("back");
  });

  it("reads the name whatever its case or spaces", () => {
    expect(muscleForName("  Upper Back ")).toBe("back");
  });

  it("counts the adductors as their own muscle, not as glutes; the abductors stay in glutes", () => {
    expect(muscleForName("adductors")).toBe("adductors");
    expect(muscleForName("abductors")).toBe("glutes");
  });

  it("leaves out the cardiovascular system and names it does not know", () => {
    expect(muscleForName("cardiovascular system")).toBeNull();
    expect(muscleForName("tail")).toBeNull();
    expect(MUSCLE_BY_NAME["cardiovascular system"]).toBeNull();
  });
});

describe("muscleLoad", () => {
  it("counts 1 for the primary muscle and 0.5 for each distinct secondary one", () => {
    const { muscles } = muscleLoad([row("bench", 2, hoursAgo(60)), row("press", 2, hoursAgo(60))], exercises, now);
    const load = byMuscle(muscles);

    expect(load.chest.weeklySets).toBe(2);
    // 2 from the press (primary) + 1 from the bench (secondary); deltoids and shoulders count once.
    expect(load.shoulders.weeklySets).toBe(3);
    expect(load.triceps.weeklySets).toBe(1);
    expect(load.traps.weeklySets).toBe(1);
  });

  it("counts the calendar week from Monday 00:00 to now: Sunday 23:59 before it is last week", () => {
    const { muscles } = muscleLoad(
      [row("curl", 3, local(2026, 11, 22, 23, 59)), row("curl", 2, local(2026, 11, 23, 0, 0))],
      exercises,
      now
    );

    expect(byMuscle(muscles).biceps).toMatchObject({ weeklySets: 2, directSets: 2, indirectSets: 0 });
  });

  it("starts again on Monday at 00:00, whatever was trained on Sunday night", () => {
    const monday = new Date(2026, 10, 30, 9);
    const { muscles } = muscleLoad(
      [row("curl", 4, local(2026, 11, 29, 20)), row("curl", 1, local(2026, 11, 30, 0, 0))],
      exercises,
      monday
    );

    expect(byMuscle(muscles).biceps).toMatchObject({ weeklySets: 1, directSets: 1, volumeState: "low" });
  });

  it("keeps recovery in real hours across Monday 00:00, and lists the muscle at 0 sets", () => {
    // 13 h after Sunday's sets: a new week with nothing in it, still recovering.
    const monday = new Date(2026, 10, 30, 9);
    const biceps = byMuscle(muscleLoad([row("curl", 3, local(2026, 11, 29, 20))], exercises, monday).muscles).biceps;

    expect(biceps).toMatchObject({
      weeklySets: 0,
      directSets: 0,
      indirectSets: 0,
      volumeState: "low",
      hoursSinceLast: 13,
      recovering: true,
      spike: false,
    });
  });

  it.each([
    [9, true, 9.5, "low"],
    [10, false, 10, "inRange"],
    [20, false, 20, "inRange"],
    [20, true, 20.5, "high"],
  ])("with %p sets of curls (and a row: %p) it is %p sets, %p", (curls, withRow, sets, state) => {
    const rows = [row("curl", curls as number, hoursAgo(60))];
    if (withRow) rows.push(row("row", 1, hoursAgo(60)));

    const biceps = byMuscle(muscleLoad(rows, exercises, now).muscles).biceps;

    expect(biceps.weeklySets).toBe(sets);
    expect(biceps.volumeState).toBe(state);
  });

  it("names its thresholds", () => {
    expect([VOLUME_LOW, VOLUME_HIGH, RECOVERY_HOURS, SPIKE_RATIO]).toEqual([10, 20, 48, 1.5]);
  });

  it("is recovering 47 h after the last set but not 49 h after", () => {
    const at47 = byMuscle(muscleLoad([row("curl", 1, hoursAgo(47))], exercises, now).muscles).biceps;
    const at49 = byMuscle(muscleLoad([row("curl", 1, hoursAgo(49))], exercises, now).muscles).biceps;

    expect(at47).toMatchObject({ hoursSinceLast: 47, recovering: true });
    expect(at49).toMatchObject({ hoursSinceLast: 49, recovering: false });
  });

  it("takes the last set of the muscle, primary or secondary", () => {
    const biceps = byMuscle(
      muscleLoad([row("curl", 1, hoursAgo(100)), row("row", 1, hoursAgo(10))], exercises, now).muscles
    ).biceps;

    expect(biceps.hoursSinceLast).toBe(10);
  });

  // The four weeks before this one have 4 sets each: an average of 4.
  const history = () => [1, 2, 3, 4].map((week) => row("curl", 4, daysAgo(week * 7 + 1)));

  it("is no spike at exactly 1.5 times the average of the 4 weeks before", () => {
    const biceps = byMuscle(muscleLoad([...history(), row("curl", 6, hoursAgo(60))], exercises, now).muscles).biceps;

    expect(biceps.weeklySets).toBe(6);
    expect(biceps.spike).toBe(false);
  });

  it("is a spike above 1.5 times the average of the 4 weeks before", () => {
    const biceps = byMuscle(muscleLoad([...history(), row("curl", 7, hoursAgo(60))], exercises, now).muscles).biceps;

    expect(biceps.weeklySets).toBe(7);
    expect(biceps.spike).toBe(true);
  });

  it("averages over all 4 weeks, also the empty ones", () => {
    // 8 sets three weeks ago: an average of 2, so 3 sets now are not a spike and 4 are.
    const old = () => row("curl", 8, daysAgo(22));

    expect(byMuscle(muscleLoad([old(), row("curl", 3, hoursAgo(60))], exercises, now).muscles).biceps.spike).toBe(false);
    expect(byMuscle(muscleLoad([old(), row("curl", 4, hoursAgo(60))], exercises, now).muscles).biceps.spike).toBe(true);
  });

  it("is no spike without sets in the 4 weeks before: a first week is not a spike", () => {
    const biceps = byMuscle(muscleLoad([row("curl", 25, hoursAgo(60))], exercises, now).muscles).biceps;

    expect(biceps.spike).toBe(false);
    expect(biceps.volumeState).toBe("high");
  });

  it("leaves out the names it does not know, and counts them", () => {
    const { muscles, ignored } = muscleLoad([row("cardio", 2, hoursAgo(60))], exercises, now);

    expect(muscles).toEqual([]);
    expect(ignored).toEqual({ "cardiovascular system": 2, tail: 2 });
  });

  it("dates a set without a time on the day of its workout", () => {
    // Started 30 h ago, logged before set times were kept.
    const biceps = byMuscle(muscleLoad([row("curl", 3, null, hoursAgo(30))], exercises, now).muscles).biceps;

    expect(biceps).toMatchObject({ weeklySets: 3, hoursSinceLast: 30, recovering: true });
  });

  it("lists the muscles trained in the last 28 days, the most sets first", () => {
    const { muscles } = muscleLoad(
      [row("curl", 2, daysAgo(20)), row("squat", 4, hoursAgo(60)), row("bench", 3, daysAgo(29))],
      exercises,
      now
    );

    expect(muscles.map((load) => [load.muscle, load.weeklySets])).toEqual([
      ["quads", 4],
      ["glutes", 2],
      ["biceps", 0],
    ]);
  });

  describe("direct and indirect sets", () => {
    it("gives a primary-only exercise its sets as direct and none indirect", () => {
      const biceps = byMuscle(muscleLoad([row("curl", 4, hoursAgo(60))], exercises, now).muscles).biceps;

      expect(biceps).toMatchObject({ weeklySets: 4, directSets: 4, indirectSets: 0 });
    });

    it("counts a secondary contribution as indirect", () => {
      const load = byMuscle(muscleLoad([row("squat", 3, hoursAgo(60))], exercises, now).muscles);

      expect(load.glutes).toMatchObject({ weeklySets: 1.5, directSets: 0, indirectSets: 1.5 });
      expect(load.quads).toMatchObject({ weeklySets: 3, directSets: 3, indirectSets: 0 });
    });

    it("adds up to the weekly sets", () => {
      const { muscles } = muscleLoad(
        [
          row("curl", 19, hoursAgo(60)),
          row("row", 21, hoursAgo(30)),
          row("bench", 3, hoursAgo(20)),
          row("press", 5, hoursAgo(10)),
        ],
        exercises,
        now
      );

      expect(byMuscle(muscles).biceps).toMatchObject({ weeklySets: 29.5, directSets: 19, indirectSets: 10.5 });
      for (const load of muscles) expect(load.directSets + load.indirectSets).toBe(load.weeklySets);
    });

    it("counts neither for the sets before this calendar week", () => {
      const biceps = byMuscle(
        muscleLoad(
          [row("curl", 4, daysAgo(7)), row("row", 2, daysAgo(10)), row("curl", 1, hoursAgo(60))],
          exercises,
          now
        ).muscles
      ).biceps;

      expect(biceps).toMatchObject({ weeklySets: 1, directSets: 1, indirectSets: 0 });
    });
  });

  describe("with the weights the database gives", () => {
    // As the view (exercise_muscles) returns corrected exercises: the corrected
    // primary, and each secondary with its weight (0.5, or 0.25 for a minor one).
    const corrected: Record<string, ExerciseMuscles> = {
      legPress: {
        target: "quads",
        secondary: [
          { muscle: "glutes", weight: 0.5 },
          { muscle: "hamstrings", weight: 0.25 },
        ],
      },
      seatedRow: {
        target: "upper back",
        secondary: [
          { muscle: "biceps", weight: 0.5 },
          { muscle: "forearms", weight: 0.25 },
        ],
      },
      adduction: { target: "adductors", secondary: [] },
      // Not corrected: its catalog secondaries at 0.5.
      stretch: { target: "adductors", secondary: half("hamstrings", "glutes") },
    };

    it("counts the muscles it is given: the primary as direct, 0.5 and 0.25 secondaries as indirect", () => {
      const load = byMuscle(muscleLoad([row("legPress", 4, hoursAgo(60))], corrected, now).muscles);

      expect(load.quads).toMatchObject({ weeklySets: 4, directSets: 4, indirectSets: 0 });
      expect(load.glutes).toMatchObject({ weeklySets: 2, directSets: 0, indirectSets: 2 });
      expect(load.hamstrings).toMatchObject({ weeklySets: 1, directSets: 0, indirectSets: 1 });
      expect(load.calves).toBeUndefined();
    });

    it("adds a quarter set per minor secondary, and direct + indirect is still the weekly sets", () => {
      const { muscles } = muscleLoad(
        [row("seatedRow", 3, hoursAgo(60)), row("curl", 2, hoursAgo(10))],
        { ...exercises, ...corrected },
        now
      );
      const load = byMuscle(muscles);

      expect(load.back).toMatchObject({ weeklySets: 3, directSets: 3, indirectSets: 0 });
      expect(load.biceps).toMatchObject({ weeklySets: 3.5, directSets: 2, indirectSets: 1.5 });
      expect(load.forearms).toMatchObject({ weeklySets: 0.75, directSets: 0, indirectSets: 0.75, volumeState: "low" });
      for (const muscle of muscles) expect(muscle.directSets + muscle.indirectSets).toBe(muscle.weeklySets);
    });

    it("counts a muscle once, with its first weight, and never a secondary that is the primary muscle", () => {
      const twice: Record<string, ExerciseMuscles> = {
        press: {
          target: "quads",
          secondary: [
            { muscle: "quadriceps", weight: 0.5 },
            { muscle: "hamstrings", weight: 0.25 },
            { muscle: "hamstrings", weight: 0.5 },
          ],
        },
      };
      const load = byMuscle(muscleLoad([row("press", 4, hoursAgo(60))], twice, now).muscles);

      expect(load.quads).toMatchObject({ weeklySets: 4, directSets: 4, indirectSets: 0 });
      expect(load.hamstrings).toMatchObject({ weeklySets: 1, directSets: 0, indirectSets: 1 });
    });

    it("lists the adductors like any other muscle: range, recovery and spike", () => {
      const history = [1, 2, 3, 4].map((week) => row("adduction", 2, daysAgo(week * 7 + 1)));
      const { muscles } = muscleLoad(
        [...history, row("adduction", 8, hoursAgo(20)), row("stretch", 4, hoursAgo(30))],
        corrected,
        now
      );
      const load = byMuscle(muscles);

      expect(load.adductors).toMatchObject({
        weeklySets: 12,
        directSets: 12,
        indirectSets: 0,
        volumeState: "inRange",
        hoursSinceLast: 20,
        recovering: true,
        spike: true,
      });
      // Only the stretch's secondaries reach the glutes.
      expect(load.glutes).toMatchObject({ weeklySets: 2, indirectSets: 2 });
    });
  });

  it("counts nothing for an exercise that doesn't count: no target and no secondaries", () => {
    // As the view returns an exercise with a no-target correction (a stretch, mobility).
    const noLoad: Record<string, ExerciseMuscles> = { ...exercises, stretch: { target: null, secondary: [] } };

    expect(muscleLoad([row("stretch", 5, hoursAgo(10))], noLoad, now)).toEqual({ muscles: [], ignored: {} });
    // Next to other sets it adds nothing to anyone.
    const { muscles, ignored } = muscleLoad([row("stretch", 5, hoursAgo(10)), row("curl", 3, hoursAgo(60))], noLoad, now);
    expect(muscles.map((load) => [load.muscle, load.weeklySets])).toEqual([["biceps", 3]]);
    expect(ignored).toEqual({});
  });

  it("skips the exercises whose muscles it does not have", () => {
    expect(muscleLoad([row("unknown", 3, hoursAgo(60))], exercises, now)).toEqual({ muscles: [], ignored: {} });
  });
});

describe("calendar weeks", () => {
  it("compares the week with the 4 calendar weeks before it, Monday to Sunday", () => {
    // Sunday 25 Oct at night is five weeks back: it is not in the average.
    const outside = byMuscle(
      muscleLoad([row("curl", 8, local(2026, 10, 25, 23, 30)), row("curl", 4, hoursAgo(60))], exercises, now).muscles
    ).biceps;
    // Monday 26 Oct just after midnight is four weeks back: an average of 2, so 4 is a spike.
    const inside = byMuscle(
      muscleLoad([row("curl", 8, local(2026, 10, 26, 0, 30)), row("curl", 4, hoursAgo(60))], exercises, now).muscles
    ).biceps;

    expect(outside).toMatchObject({ weeklySets: 4, spike: false });
    expect(inside).toMatchObject({ weeklySets: 4, spike: true });
  });

  it("is the current week when no week is given", () => {
    const rows = [row("curl", 3, hoursAgo(60)), row("squat", 2, daysAgo(9))];

    expect(muscleLoad(rows, exercises, now, new Date(2026, 10, 23))).toEqual(muscleLoad(rows, exercises, now));
  });

  describe("a past week", () => {
    // Any day of the week picks it: Wednesday 18 Nov is the week of Monday 16 Nov.
    const week = new Date(2026, 10, 18, 15);
    const rows = () => [
      row("curl", 4, local(2026, 11, 18, 10)),
      // Sunday night still belongs to that week.
      row("row", 2, local(2026, 11, 22, 23)),
      // Only the week before: not listed, even though it is within 28 days.
      row("bench", 3, local(2026, 11, 10, 10)),
      // This week: not in that week, and no recovery in a past week.
      row("squat", 5, hoursAgo(60)),
      row("curl", 1, hoursAgo(10)),
      // Its 4 weeks before start on Monday 19 Oct: 2 sets there, an average of 0.5.
      row("curl", 2, local(2026, 10, 19, 0, 30)),
      // Five weeks before: out of its average.
      row("row", 8, local(2026, 10, 18, 23, 30)),
    ];

    it("lists only the muscles trained that week, with its sets, direct and indirect", () => {
      const { muscles } = muscleLoad(rows(), exercises, now, week);

      expect(muscles.map((load) => [load.muscle, load.weeklySets, load.directSets, load.indirectSets])).toEqual([
        ["biceps", 5, 4, 1],
        ["back", 2, 2, 0],
      ]);
    });

    it("is never recovering, and spikes against its own 4 weeks before", () => {
      const load = byMuscle(muscleLoad(rows(), exercises, now, week).muscles);

      expect(load.biceps).toMatchObject({ volumeState: "low", recovering: false, spike: true });
      expect(load.back).toMatchObject({ recovering: false, spike: false });
    });

    it("lists nothing for a week without sets", () => {
      expect(muscleLoad(rows(), exercises, now, new Date(2026, 9, 7)).muscles).toEqual([]);
    });
  });

  describe("across a clock change (Europe/Madrid)", () => {
    inMadrid();

    it("runs in a time zone where those weeks are 167 h and 169 h long", () => {
      expect(new Date(2026, 2, 30).getTime() - new Date(2026, 2, 23).getTime()).toBe(167 * HOUR);
      expect(new Date(2026, 9, 26).getTime() - new Date(2026, 9, 19).getTime()).toBe(169 * HOUR);
    });

    it("starts the week on Monday 00:00 local time after the clocks go forward", () => {
      const monday = new Date(2026, 2, 30, 9);
      const rows = [
        row("curl", 3, local(2026, 3, 23, 0, 15)),
        row("curl", 4, local(2026, 3, 29, 23, 45)),
        row("curl", 2, local(2026, 3, 30, 0, 15)),
      ];

      expect(byMuscle(muscleLoad(rows, exercises, monday).muscles).biceps).toMatchObject({
        weeklySets: 2,
        hoursSinceLast: 8.75,
        recovering: true,
      });
      // The 167 h week before holds its Monday 00:15 and its Sunday 23:45.
      expect(byMuscle(muscleLoad(rows, exercises, monday, new Date(2026, 2, 23)).muscles).biceps).toMatchObject({
        weeklySets: 7,
        recovering: false,
      });
    });

    it("starts the week on Monday 00:00 local time after the clocks go back", () => {
      const monday = new Date(2026, 9, 26, 0, 30);
      const rows = [
        row("curl", 5, local(2026, 10, 19, 0, 15)),
        row("curl", 1, local(2026, 10, 25, 23, 45)),
        row("curl", 2, local(2026, 10, 26, 0, 10)),
      ];

      expect(byMuscle(muscleLoad(rows, exercises, monday).muscles).biceps.weeklySets).toBe(2);
      expect(byMuscle(muscleLoad(rows, exercises, monday, new Date(2026, 9, 19)).muscles).biceps.weeklySets).toBe(6);
    });
  });
});

describe("loadExerciseIds", () => {
  it("lists once each exercise with a set in the 5 calendar weeks the load looks at", () => {
    const rows = [
      row("curl", 1, hoursAgo(60)),
      row("curl", 1, daysAgo(10)),
      row("squat", 1, daysAgo(34)),
      row("bench", 1, daysAgo(35)),
      row("press", 1, null, hoursAgo(30)),
    ];

    expect(loadExerciseIds(rows, now)).toEqual(["curl", "squat", "press"]);
  });

  it("for this week, starts on the Monday 00:00 four weeks before", () => {
    const rows = [
      row("squat", 1, local(2026, 10, 25, 23, 30)),
      row("curl", 1, local(2026, 10, 26, 0, 30)),
      row("bench", 1, hoursAgo(60)),
    ];

    expect(loadExerciseIds(rows, now)).toEqual(["curl", "bench"]);
  });

  it("for a past week, lists that week and its 4 before, nothing after", () => {
    const rows = [
      row("press", 1, hoursAgo(60)),
      row("curl", 1, local(2026, 11, 18, 10)),
      row("squat", 1, local(2026, 10, 19, 0, 30)),
      row("bench", 1, local(2026, 10, 18, 23, 30)),
      row("row", 1, local(2026, 11, 23, 0, 5)),
    ];

    expect(loadExerciseIds(rows, now, new Date(2026, 10, 16))).toEqual(["curl", "squat"]);
  });
});
