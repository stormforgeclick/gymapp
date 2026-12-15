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

  it("counts the last 7 × 24 h: a set exactly 7 days old is out", () => {
    const { muscles } = muscleLoad(
      [row("curl", 1, daysAgo(7)), row("curl", 2, new Date(now.getTime() - 7 * 24 * HOUR + 60_000).toISOString())],
      exercises,
      now
    );

    expect(byMuscle(muscles).biceps.weeklySets).toBe(2);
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

    it("counts neither for the sets outside the last 7 × 24 h", () => {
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

describe("loadExerciseIds", () => {
  it("lists once each exercise with a set in the 5 weeks the load looks at", () => {
    const rows = [
      row("curl", 1, hoursAgo(60)),
      row("curl", 1, daysAgo(10)),
      row("squat", 1, daysAgo(34)),
      row("bench", 1, daysAgo(35)),
      row("press", 1, null, hoursAgo(30)),
    ];

    expect(loadExerciseIds(rows, now)).toEqual(["curl", "squat", "press"]);
  });
});
