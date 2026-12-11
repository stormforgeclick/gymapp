import type { ProgressSession, ProgressSet } from "@/hooks/api/progress/queries";
import { makeProgressSession } from "@/test-utils/factories";
import {
  defaultExercise,
  estimateOneRepMax,
  exerciseHistory,
  groupSessions,
  isBodyweight,
  metricSeries,
  metricsFor,
  personalRecords,
  rangeDelta,
  recentRecords,
  trainedExercises,
  workoutDates,
} from "../progress";

// Dates are built with the local-time constructor so nothing depends on the
// time zone the tests run in. "Today" is Sunday 29 Nov 2026.
const at = (month: number, day: number, hour = 10) =>
  new Date(2026, month - 1, day, hour).toISOString();
const now = new Date(2026, 10, 29, 12);

const BENCH = "bench";
const SQUAT = "squat";
const PULLUP = "pullup";

const session = (
  workout: string,
  exercise: string,
  finished: string,
  sets: ProgressSet[],
  name = exercise
): ProgressSession =>
  makeProgressSession({
    workout_id: workout,
    gymbro_exercise_id: exercise,
    started_at: finished,
    finished_at: finished,
    name,
    sets,
  });

const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });
const setAt = (weight: number | null, reps: number, completedAt: string): ProgressSet => ({
  weight,
  reps,
  completed_at: completedAt,
});
/** A moment of November 2026 in the device's own time zone. */
const localIso = (day: number, hour: number, minute = 0) =>
  new Date(2026, 10, day, hour, minute).toISOString();
const dayOf = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()];

// Started at 23:30 on the 20th: two bench sets before midnight, then three squat
// sets after it. Finished on the 21st.
const lateWorkout = [
  makeProgressSession({
    workout_id: "late",
    gymbro_exercise_id: BENCH,
    started_at: localIso(20, 23, 30),
    finished_at: localIso(21, 0, 40),
    name: BENCH,
    sets: [setAt(60, 10, localIso(20, 23, 40)), setAt(60, 10, localIso(20, 23, 50))],
  }),
  makeProgressSession({
    workout_id: "late",
    gymbro_exercise_id: SQUAT,
    started_at: localIso(20, 23, 30),
    finished_at: localIso(21, 0, 40),
    name: SQUAT,
    sets: [
      setAt(80, 5, localIso(21, 0, 5)),
      setAt(80, 5, localIso(21, 0, 15)),
      setAt(80, 5, localIso(21, 0, 25)),
    ],
  }),
];

describe("estimateOneRepMax", () => {
  it("is the weight itself for a single rep", () => {
    expect(estimateOneRepMax(100, 1)).toBe(100);
  });

  it("adds a thirtieth of the weight for every rep (Epley)", () => {
    expect(estimateOneRepMax(100, 10)).toBeCloseTo(133.33, 2);
    expect(estimateOneRepMax(80, 5)).toBeCloseTo(93.33, 2);
  });

  it.each([
    [0, 5],
    [60, 0],
    [-5, 5],
  ])("is 0 when there is nothing to estimate (%p kg x %p)", (weight, reps) => {
    expect(estimateOneRepMax(weight, reps)).toBe(0);
  });
});

describe("groupSessions", () => {
  it("joins an exercise done twice in the same workout into one session", () => {
    const rows = [
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w1", BENCH, at(11, 1), [set(60, 8)]),
    ];

    const grouped = groupSessions(rows);

    expect(grouped).toHaveLength(1);
    expect(grouped[0].sets).toEqual([set(60, 10), set(60, 8)]);
  });

  it("keeps other exercises and other workouts apart, in the order they came", () => {
    const rows = [
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w1", SQUAT, at(11, 1), [set(80, 5)]),
      session("w2", BENCH, at(11, 8), [set(62.5, 10)]),
    ];

    expect(groupSessions(rows).map((s) => `${s.workout_id}/${s.gymbro_exercise_id}`)).toEqual([
      "w1/bench",
      "w1/squat",
      "w2/bench",
    ]);
  });

  it("does not change the rows it is given", () => {
    const rows = [
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w1", BENCH, at(11, 1), [set(60, 8)]),
    ];

    groupSessions(rows);

    expect(rows[0].sets).toEqual([set(60, 10)]);
  });
});

describe("exerciseHistory", () => {
  it("has one point per workout with that session's figures", () => {
    const history = exerciseHistory(
      [session("w1", BENCH, at(11, 1), [set(60, 10), set(60, 8), set(70, 5)])],
      BENCH
    );

    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      workoutId: "w1",
      maxWeight: 70,
      volume: 60 * 10 + 60 * 8 + 70 * 5,
      maxReps: 10,
      totalReps: 23,
      bestSet: set(70, 5),
    });
    expect(history[0].e1rm).toBeCloseTo(81.67, 2);
    expect(history[0].date).toEqual(new Date(at(11, 1)));
  });

  it("keeps the sets of the session in the order they were done, for the list of sessions", () => {
    const [point] = exerciseHistory(
      [session("w1", BENCH, at(11, 1), [set(60, 10), set(null, 12), set(70, 5)])],
      BENCH
    );

    expect(point.sets).toEqual([set(60, 10), set(null, 12), set(70, 5)]);
  });

  it("is ordered oldest first whatever order the rows come in", () => {
    const history = exerciseHistory(
      [
        session("w2", BENCH, at(11, 8), [set(65, 8)]),
        session("w1", BENCH, at(11, 1), [set(60, 8)]),
      ],
      BENCH
    );

    expect(history.map((point) => point.workoutId)).toEqual(["w1", "w2"]);
  });

  it("only looks at the exercise it is asked for", () => {
    const history = exerciseHistory(
      [session("w1", BENCH, at(11, 1), [set(60, 8)]), session("w1", SQUAT, at(11, 1), [set(90, 5)])],
      SQUAT
    );

    expect(history).toHaveLength(1);
    expect(history[0].maxWeight).toBe(90);
  });

  it("leaves sets without weight out of the weight figures but keeps their reps", () => {
    const [point] = exerciseHistory(
      [session("w1", BENCH, at(11, 1), [set(null, 12), set(0, 15), set(60, 10)])],
      BENCH
    );

    expect(point.maxWeight).toBe(60);
    expect(point.volume).toBe(600);
    expect(point.bestSet).toEqual(set(60, 10));
    expect(point.maxReps).toBe(15);
    expect(point.totalReps).toBe(37);
  });

  it("has no weight figures for a session where nothing carried weight", () => {
    const [point] = exerciseHistory([session("w1", PULLUP, at(11, 1), [set(null, 8), set(null, 6)])], PULLUP);

    expect(point.e1rm).toBeNull();
    expect(point.maxWeight).toBeNull();
    expect(point.volume).toBeNull();
    expect(point.maxReps).toBe(8);
    expect(point.totalReps).toBe(14);
  });

  it("takes the set with the most reps as the best one when there is no weight", () => {
    const [point] = exerciseHistory([session("w1", PULLUP, at(11, 1), [set(null, 6), set(null, 9)])], PULLUP);

    expect(point.bestSet).toEqual(set(null, 9));
  });

  it("counts an exercise done twice in a workout as one point", () => {
    const history = exerciseHistory(
      [session("w1", BENCH, at(11, 1), [set(60, 10)]), session("w1", BENCH, at(11, 1), [set(70, 5)])],
      BENCH
    );

    expect(history).toHaveLength(1);
    expect(history[0].maxWeight).toBe(70);
  });

  it("is empty for an exercise that was never done", () => {
    expect(exerciseHistory([session("w1", BENCH, at(11, 1), [set(60, 8)])], SQUAT)).toEqual([]);
  });
});

describe("isBodyweight and metricsFor", () => {
  const weighted = exerciseHistory([session("w1", BENCH, at(11, 1), [set(60, 8)])], BENCH);
  const bodyweight = exerciseHistory([session("w1", PULLUP, at(11, 1), [set(null, 8)])], PULLUP);
  const loadedLater = exerciseHistory(
    [session("w1", PULLUP, at(11, 1), [set(null, 8)]), session("w2", PULLUP, at(11, 8), [set(10, 6)])],
    PULLUP
  );

  it("is bodyweight only when no session ever carried weight", () => {
    expect(isBodyweight(bodyweight)).toBe(true);
    expect(isBodyweight(weighted)).toBe(false);
    expect(isBodyweight(loadedLater)).toBe(false);
  });

  it("is not bodyweight when there is no history to say so", () => {
    expect(isBodyweight([])).toBe(false);
  });

  it("measures lifted weight by strength, top weight and volume, and bodyweight work by reps", () => {
    expect(metricsFor(weighted)).toEqual(["e1rm", "maxWeight", "volume"]);
    expect(metricsFor(bodyweight)).toEqual(["maxReps", "totalReps"]);
  });
});

describe("metricSeries", () => {
  const history = exerciseHistory(
    [
      session("w1", BENCH, at(8, 1), [set(50, 10)]),
      session("w2", BENCH, at(10, 20), [set(60, 10)]),
      session("w3", BENCH, at(11, 1), [set(null, 12)]),
      session("w4", BENCH, at(11, 20), [set(70, 5)]),
    ],
    BENCH
  );

  it("gives the value of the chosen metric for every session with 'all'", () => {
    const series = metricSeries(history, "maxWeight", "all", now);

    expect(series.map((p) => p.value)).toEqual([50, 60, 70]);
    expect(series[0].date).toEqual(new Date(at(8, 1)));
    expect(series[0].point).toBe(history[0]);
  });

  it("skips sessions that have no value for that metric", () => {
    expect(metricSeries(history, "volume", "all", now)).toHaveLength(3);
    expect(metricSeries(history, "totalReps", "all", now)).toHaveLength(4);
  });

  it("keeps the last month, three months or year", () => {
    expect(metricSeries(history, "maxWeight", "1m", now).map((p) => p.value)).toEqual([70]);
    expect(metricSeries(history, "maxWeight", "3m", now).map((p) => p.value)).toEqual([60, 70]);
    expect(metricSeries(history, "maxWeight", "1y", now).map((p) => p.value)).toEqual([50, 60, 70]);
  });

  it("includes a session from exactly one month ago", () => {
    const edge = exerciseHistory([session("w1", BENCH, at(10, 29, 12), [set(60, 8)])], BENCH);

    expect(metricSeries(edge, "maxWeight", "1m", now)).toHaveLength(1);
  });
});

describe("rangeDelta", () => {
  const history = exerciseHistory(
    [session("w1", BENCH, at(10, 1), [set(60, 10)]), session("w2", BENCH, at(11, 1), [set(70, 10)])],
    BENCH
  );

  it("is the last value minus the first", () => {
    expect(rangeDelta(metricSeries(history, "maxWeight", "all", now))).toBe(10);
  });

  it("is negative when the figure went down", () => {
    const down = exerciseHistory(
      [session("w1", BENCH, at(10, 1), [set(70, 10)]), session("w2", BENCH, at(11, 1), [set(65, 10)])],
      BENCH
    );

    expect(rangeDelta(metricSeries(down, "maxWeight", "all", now))).toBe(-5);
  });

  it("is null when there is nothing to compare", () => {
    expect(rangeDelta(metricSeries(history, "maxWeight", "1m", now).slice(0, 1))).toBeNull();
    expect(rangeDelta([])).toBeNull();
  });
});

describe("personalRecords", () => {
  it("counts a session that beats every earlier one, but not the first", () => {
    const records = personalRecords([
      session("w1", BENCH, at(11, 1), [set(60, 10)]), // 80
      session("w2", BENCH, at(11, 8), [set(65, 10)]), // 86.7  record
      session("w3", BENCH, at(11, 15), [set(60, 10)]), // 80    no
      session("w4", BENCH, at(11, 22), [set(70, 10)]), // 93.3  record
    ]);

    expect(records.map((r) => r.workoutId)).toEqual(["w4", "w2"]);
    expect(records[1]).toMatchObject({
      exerciseId: BENCH,
      metric: "e1rm",
      date: new Date(at(11, 8)),
      bestSet: set(65, 10),
    });
    expect(records[1].value).toBeCloseTo(86.67, 2);
    expect(records[1].previous).toBeCloseTo(80, 2);
  });

  it("does not count a tie as a record", () => {
    const records = personalRecords([
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w2", BENCH, at(11, 8), [set(60, 10)]),
    ]);

    expect(records).toEqual([]);
  });

  it("is never a record on the first session of an exercise", () => {
    expect(personalRecords([session("w1", BENCH, at(11, 1), [set(100, 5)])])).toEqual([]);
  });

  it("measures an exercise that is only bodyweight by its best set of reps", () => {
    const records = personalRecords([
      session("w1", PULLUP, at(11, 1), [set(null, 8)]),
      session("w2", PULLUP, at(11, 8), [set(null, 10), set(null, 7)]),
    ]);

    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ metric: "maxReps", value: 10, previous: 8 });
  });

  it("skips a session of a weighted exercise that carried no weight", () => {
    const records = personalRecords([
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w2", BENCH, at(11, 8), [set(null, 20)]),
      session("w3", BENCH, at(11, 15), [set(65, 10)]),
    ]);

    expect(records.map((r) => r.workoutId)).toEqual(["w3"]);
  });

  it("lists the newest first across exercises", () => {
    const records = personalRecords([
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w1", SQUAT, at(11, 1), [set(80, 5)]),
      session("w2", SQUAT, at(11, 8), [set(90, 5)]),
      session("w3", BENCH, at(11, 15), [set(65, 10)]),
    ]);

    expect(records.map((r) => `${r.exerciseId}/${r.workoutId}`)).toEqual(["bench/w3", "squat/w2"]);
  });

  it("carries the exercise name for the list", () => {
    const records = personalRecords([
      session("w1", BENCH, at(11, 1), [set(60, 10)], "Bench press"),
      session("w2", BENCH, at(11, 8), [set(65, 10)], "Bench press"),
    ]);

    expect(records[0].name).toBe("Bench press");
  });
});

describe("recentRecords", () => {
  const records = personalRecords([
    session("w1", BENCH, at(9, 1), [set(60, 10)]),
    session("w2", BENCH, at(10, 20), [set(65, 10)]),
    session("w3", BENCH, at(11, 25), [set(70, 10)]),
  ]);

  it("keeps the records from the last 30 days by default", () => {
    expect(recentRecords(records, now).map((r) => r.workoutId)).toEqual(["w3"]);
  });

  it("takes the number of days it is given", () => {
    expect(recentRecords(records, now, 60).map((r) => r.workoutId)).toEqual(["w3", "w2"]);
  });
});

describe("trainedExercises", () => {
  const sessions = [
    session("w1", BENCH, at(11, 1), [set(60, 10)], "Bench press"),
    session("w2", BENCH, at(11, 8), [set(65, 10)], "Bench press"),
    session("w2", SQUAT, at(11, 8), [set(80, 5)], "Squat"),
    session("w3", SQUAT, at(11, 15), [set(80, 5)], "Squat"),
    session("w4", PULLUP, at(11, 22), [set(null, 8)], "Pull-up"),
  ];

  it("lists each exercise once, the most recently trained first", () => {
    expect(trainedExercises(sessions).map((e) => e.exerciseId)).toEqual([PULLUP, SQUAT, BENCH]);
  });

  it("carries what the picker shows: name, number of sessions and last date", () => {
    const bench = trainedExercises(sessions).find((e) => e.exerciseId === BENCH);

    expect(bench).toMatchObject({ name: "Bench press", sessions: 2, lastDate: new Date(at(11, 8)) });
  });

  it("shows the last estimated 1RM, or the best reps for bodyweight work", () => {
    const [pullup, , bench] = trainedExercises(sessions);

    expect(pullup).toMatchObject({ metric: "maxReps", lastValue: 8 });
    expect(bench.metric).toBe("e1rm");
    expect(bench.lastValue).toBeCloseTo(86.67, 2);
  });

  it("says whether the last session was better, worse or the same as the one before", () => {
    const byId = Object.fromEntries(trainedExercises(sessions).map((e) => [e.exerciseId, e.trend]));

    expect(byId[BENCH]).toBe("up");
    expect(byId[SQUAT]).toBe("flat");
    expect(byId[PULLUP]).toBeNull();

    const down = trainedExercises([
      session("w1", BENCH, at(11, 1), [set(70, 10)]),
      session("w2", BENCH, at(11, 8), [set(60, 10)]),
    ]);
    expect(down[0].trend).toBe("down");
  });

  it("keeps the last 1RM it could measure when the latest session carried no weight", () => {
    const [bench] = trainedExercises([
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w2", BENCH, at(11, 8), [set(null, 20)]),
    ]);

    expect(bench.sessions).toBe(2);
    expect(bench.lastDate).toEqual(new Date(at(11, 8)));
    expect(bench.lastValue).toBeCloseTo(80, 2);
    expect(bench.trend).toBeNull();
  });

  it("is empty when nothing was trained", () => {
    expect(trainedExercises([])).toEqual([]);
  });
});

describe("workoutDates", () => {
  it("has one date per workout, however many exercises it had, oldest first", () => {
    const dates = workoutDates([
      session("w2", BENCH, at(11, 8), [set(60, 10)]),
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w1", SQUAT, at(11, 1), [set(80, 5)]),
    ]);

    expect(dates).toEqual([new Date(at(11, 1)), new Date(at(11, 8))]);
  });

  // "entrene ayer pero olvide registrar un par de series y al completarlo hoy en la app me lo cuenta como hoy"
  it("dates a workout by the day it was started, not the day it was finished", () => {
    const dates = workoutDates([
      makeProgressSession({
        workout_id: "w1",
        gymbro_exercise_id: BENCH,
        started_at: at(11, 8),
        finished_at: at(11, 9),
        name: BENCH,
        sets: [set(60, 10)],
      }),
    ]);

    expect(dates).toEqual([new Date(at(11, 8))]);
  });

  it("is empty when nothing was trained", () => {
    expect(workoutDates([])).toEqual([]);
  });

  // "Alinea los entrenamientos para que tome el dia en el que se hicieron la mayoria de series"
  it("dates a workout started on one day by the next day when most of its sets were done then", () => {
    const dates = workoutDates(lateWorkout);

    expect(dates).toHaveLength(1);
    expect(dayOf(dates[0])).toEqual([2026, 11, 21]);
  });
});

describe("the day of a workout on the chart", () => {
  // The bench sets were done before midnight, but most of the workout after it.
  it("puts a session on the day most sets of its workout were done", () => {
    const [point] = exerciseHistory(lateWorkout, BENCH);

    expect(dayOf(point.date)).toEqual([2026, 11, 21]);
  });

  it("keeps the day a workout was started for sets done before their time was kept", () => {
    const [point] = exerciseHistory(
      [
        makeProgressSession({
          workout_id: "w1",
          gymbro_exercise_id: BENCH,
          started_at: localIso(20, 23, 30),
          finished_at: localIso(21, 1),
          name: BENCH,
          sets: [set(60, 10)],
        }),
      ],
      BENCH
    );

    expect(dayOf(point.date)).toEqual([2026, 11, 20]);
  });

  it("opens on the exercise of the latest workout by its day, not by when it was finished", () => {
    const sessions = [
      // Finished on the 27th, but done on the 20th.
      makeProgressSession({
        workout_id: "w1",
        gymbro_exercise_id: BENCH,
        started_at: localIso(20, 10),
        finished_at: localIso(27, 10),
        name: BENCH,
        sets: [setAt(60, 10, localIso(20, 10, 15))],
      }),
      makeProgressSession({
        workout_id: "w2",
        gymbro_exercise_id: SQUAT,
        started_at: localIso(22, 10),
        finished_at: localIso(22, 11),
        name: SQUAT,
        sets: [setAt(80, 5, localIso(22, 10, 15))],
      }),
    ];

    expect(defaultExercise(sessions, now)).toBe(SQUAT);
  });
});

// "Progreso ignora las series tildadas con 0 reps o sin reps al elegir el día":
// those sets don't count, but their time does, from checked_times.
describe("the day of a workout with checked sets that don't count", () => {
  // Started at 23:30 on the 20th: one bench set that counts before midnight,
  // then two squat sets checked with 0 reps after it (in no row's sets).
  const zeroRepWorkout = [
    makeProgressSession({
      workout_id: "w0",
      gymbro_exercise_id: BENCH,
      started_at: localIso(20, 23, 30),
      finished_at: localIso(21, 0, 30),
      name: BENCH,
      sets: [setAt(60, 10, localIso(20, 23, 40))],
      checked_times: [localIso(20, 23, 40), localIso(21, 0, 5), localIso(21, 0, 15)],
    }),
  ];

  it("dates the workout by every checked set, reps or not", () => {
    const dates = workoutDates(zeroRepWorkout);

    expect(dates).toHaveLength(1);
    expect(dayOf(dates[0])).toEqual([2026, 11, 21]);
  });

  it("puts the session on that day on the chart, counting only the sets with reps", () => {
    const history = exerciseHistory(zeroRepWorkout, BENCH);

    expect(history).toHaveLength(1);
    expect(dayOf(history[0].date)).toEqual([2026, 11, 21]);
    expect(history[0].sets).toEqual([setAt(60, 10, localIso(20, 23, 40))]);
    expect(history[0].volume).toBe(600);
    expect(history[0].totalReps).toBe(10);
  });

  it("opens on the exercise of the latest workout by that day", () => {
    const sessions = [
      ...zeroRepWorkout.map((row) => ({
        ...row,
        checked_times: [localIso(20, 23, 40), localIso(22, 9), localIso(22, 9, 10)],
      })),
      makeProgressSession({
        workout_id: "w2",
        gymbro_exercise_id: SQUAT,
        started_at: localIso(21, 10),
        finished_at: localIso(21, 11),
        name: SQUAT,
        sets: [setAt(80, 5, localIso(21, 10, 15))],
        checked_times: [localIso(21, 10, 15)],
      }),
    ];

    expect(defaultExercise(sessions, now)).toBe(BENCH);
  });

  // A database without checked_times (before the migration): the sets' own times.
  it("uses the times of the sets it counts when there is no list of checked times", () => {
    const [row] = zeroRepWorkout;
    const { checked_times: _omitted, ...withoutList } = row;

    expect(dayOf(workoutDates([withoutList])[0])).toEqual([2026, 11, 20]);
  });
});

describe("defaultExercise", () => {
  it("is null when nothing was trained", () => {
    expect(defaultExercise([], now)).toBeNull();
  });

  it("is the exercise with the most sessions in the last 90 days", () => {
    const sessions = [
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w2", BENCH, at(11, 8), [set(60, 10)]),
      session("w1", SQUAT, at(11, 1), [set(80, 5)]),
      session("w3", SQUAT, at(11, 22), [set(80, 5)]),
      session("w4", SQUAT, at(11, 25), [set(80, 5)]),
    ];

    expect(defaultExercise(sessions, now)).toBe(SQUAT);
  });

  it("breaks a tie with the exercise trained most recently", () => {
    const sessions = [
      session("w1", BENCH, at(11, 1), [set(60, 10)]),
      session("w2", BENCH, at(11, 22), [set(60, 10)]),
      session("w1", SQUAT, at(11, 1), [set(80, 5)]),
      session("w2", SQUAT, at(11, 8), [set(80, 5)]),
    ];

    expect(defaultExercise(sessions, now)).toBe(BENCH);
  });

  it("ignores sessions older than 90 days when there is anything newer", () => {
    const sessions = [
      session("w1", SQUAT, at(1, 5), [set(80, 5)]),
      session("w2", SQUAT, at(1, 12), [set(80, 5)]),
      session("w3", SQUAT, at(1, 19), [set(80, 5)]),
      session("w4", BENCH, at(11, 22), [set(60, 10)]),
    ];

    expect(defaultExercise(sessions, now)).toBe(BENCH);
  });

  it("falls back to the most recent exercise when nothing is recent", () => {
    const sessions = [
      session("w1", SQUAT, at(1, 5), [set(80, 5)]),
      session("w2", BENCH, at(2, 5), [set(60, 10)]),
    ];

    expect(defaultExercise(sessions, now)).toBe(BENCH);
  });
});
