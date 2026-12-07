import { makeProgressSession, makeSet } from "@/test-utils/factories";
import { formatLastTime, lastSessionSets, pairWithLastTime } from "../lastTime";

describe("lastSessionSets", () => {
  it("takes the latest finished workout with the exercise, whatever the routine", () => {
    const sessions = [
      makeProgressSession({
        routine_id: "r-1",
        finished_at: "2026-11-01T10:00:00Z",
        sets: [{ weight: 60, reps: 10 }],
      }),
      makeProgressSession({
        routine_id: "r-2",
        finished_at: "2026-11-08T10:00:00Z",
        sets: [{ weight: 80, reps: 8 }],
      }),
      makeProgressSession({
        routine_id: "r-1",
        finished_at: "2026-11-04T10:00:00Z",
        sets: [{ weight: 70, reps: 9 }],
      }),
    ];

    expect(lastSessionSets(sessions, "ge-1")).toEqual([{ weight: 80, reps: 8 }]);
  });

  it("uses the last row when the latest workout has the exercise twice", () => {
    const sessions = [
      makeProgressSession({ sets: [{ weight: 50, reps: 5 }] }),
      makeProgressSession({ sets: [{ weight: 55, reps: 6 }] }),
    ];

    expect(lastSessionSets(sessions, "ge-1")).toEqual([{ weight: 55, reps: 6 }]);
  });

  it("ignores other exercises", () => {
    const sessions = [
      makeProgressSession({ gymbro_exercise_id: "ge-1", sets: [{ weight: 60, reps: 10 }] }),
      makeProgressSession({
        gymbro_exercise_id: "ge-2",
        finished_at: "2026-11-20T10:00:00Z",
        sets: [{ weight: 100, reps: 3 }],
      }),
    ];

    expect(lastSessionSets(sessions, "ge-1")).toEqual([{ weight: 60, reps: 10 }]);
  });

  it("is null when the exercise was never done", () => {
    expect(lastSessionSets([], "ge-1")).toBeNull();
    expect(
      lastSessionSets([makeProgressSession({ gymbro_exercise_id: "ge-2" })], "ge-1")
    ).toBeNull();
  });
});

describe("pairWithLastTime", () => {
  const last = [
    { weight: 80, reps: 8 },
    { weight: 82.5, reps: 6 },
  ];

  it("skips warm-ups and pairs the work sets in order", () => {
    const sets = [
      makeSet({ id: "a", set_type: "warmup" }),
      makeSet({ id: "b" }),
      makeSet({ id: "c", set_type: "warmup" }),
      makeSet({ id: "d" }),
    ];

    expect(pairWithLastTime(sets, last)).toEqual([null, last[0], null, last[1]]);
  });

  it("gives no reference to sets beyond what was done last time", () => {
    const sets = [makeSet({ id: "a" }), makeSet({ id: "b" }), makeSet({ id: "c" })];

    expect(pairWithLastTime(sets, last)).toEqual([last[0], last[1], null]);
  });

  it("pairs drop and failure sets like normal ones", () => {
    const sets = [makeSet({ id: "a", set_type: "drop" }), makeSet({ id: "b", set_type: "failure" })];

    expect(pairWithLastTime(sets, last)).toEqual([last[0], last[1]]);
  });

  it("gives no reference at all without a last time", () => {
    const sets = [makeSet({ id: "a" }), makeSet({ id: "b" })];

    expect(pairWithLastTime(sets, null)).toEqual([null, null]);
  });
});

describe("formatLastTime", () => {
  it("writes weight×reps", () => {
    expect(formatLastTime({ weight: 80, reps: 8 }, "es-ES")).toBe("80×8");
  });

  it("writes decimals the way the language does", () => {
    expect(formatLastTime({ weight: 82.5, reps: 6 }, "es-ES")).toBe("82,5×6");
    expect(formatLastTime({ weight: 82.5, reps: 6 }, "en-US")).toBe("82.5×6");
  });

  it("writes only the reps without a weight", () => {
    expect(formatLastTime({ weight: null, reps: 12 }, "es-ES")).toBe("×12");
    expect(formatLastTime({ weight: 0, reps: 12 }, "es-ES")).toBe("×12");
  });
});
