import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import {
  buildCompleteSetPatch,
  countSets,
  getActiveSetIndex,
  isExerciseComplete,
  nextSetDefaults,
  resolveSetPlaceholders,
} from "../workoutSets";

describe("countSets", () => {
  it("counts zero for a workout without exercises", () => {
    expect(countSets([])).toEqual({ done: 0, total: 0 });
  });

  it("counts completed and total sets across every exercise", () => {
    const exercises = [
      makeWorkoutExercise({
        id: "a",
        sets: [
          makeSet({ id: "a1", completed: true }),
          makeSet({ id: "a2", completed: false }),
        ],
      }),
      makeWorkoutExercise({
        id: "b",
        sets: [makeSet({ id: "b1", completed: true })],
      }),
      makeWorkoutExercise({ id: "c", sets: [] }),
    ];

    expect(countSets(exercises)).toEqual({ done: 2, total: 3 });
  });
});

describe("nextSetDefaults", () => {
  it("starts at position 1 with nothing filled in for an exercise without sets", () => {
    const exercise = makeWorkoutExercise({ sets: [] });

    expect(nextSetDefaults(exercise)).toEqual({
      position: 1,
      weight: null,
      reps: null,
    });
  });

  it("copies the weight and reps of the last set", () => {
    const exercise = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", position: 1, weight: 40, reps: 12 }),
        makeSet({ id: "s2", position: 2, weight: 50, reps: 10 }),
      ],
    });

    expect(nextSetDefaults(exercise)).toEqual({
      position: 3,
      weight: 50,
      reps: 10,
    });
  });

  it("falls back to the planned reps when the last set has none", () => {
    const exercise = makeWorkoutExercise({
      sets: [makeSet({ position: 1, weight: 30, reps: null, target_min_reps: 8 })],
    });

    expect(nextSetDefaults(exercise).reps).toBe(8);
  });

  it("leaves reps empty when the last set has neither reps nor a plan", () => {
    const exercise = makeWorkoutExercise({
      sets: [makeSet({ reps: null, target_min_reps: null })],
    });

    expect(nextSetDefaults(exercise).reps).toBeNull();
  });

  it("does not borrow the weight of an earlier set when the last one has none", () => {
    const exercise = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", position: 1, weight: 40, reps: 10 }),
        makeSet({ id: "s2", position: 2, weight: null, reps: 10 }),
      ],
    });

    expect(nextSetDefaults(exercise).weight).toBeNull();
  });

  it("goes one past the highest position, even when the sets are not in order", () => {
    const exercise = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", position: 5 }),
        makeSet({ id: "s2", position: 2 }),
      ],
    });

    expect(nextSetDefaults(exercise).position).toBe(6);
  });
});

describe("isExerciseComplete", () => {
  it("is not complete when the exercise has no sets", () => {
    expect(isExerciseComplete(makeWorkoutExercise({ sets: [] }))).toBe(false);
  });

  it("is not complete while a set is still pending", () => {
    const exercise = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", completed: true }),
        makeSet({ id: "s2", completed: false }),
      ],
    });

    expect(isExerciseComplete(exercise)).toBe(false);
  });

  it("is complete once every set is done", () => {
    const exercise = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", completed: true }),
        makeSet({ id: "s2", completed: true }),
      ],
    });

    expect(isExerciseComplete(exercise)).toBe(true);
  });
});

describe("resolveSetPlaceholders", () => {
  it("inherits planned reps or done reps into later sets without a plan", () => {
    const sets = [
      makeSet({ id: "s1", target_min_reps: 8, target_max_reps: 12 }),
      makeSet({ id: "s2", target_min_reps: null, target_max_reps: null, reps: null }),
      makeSet({ id: "s3", target_min_reps: null, target_max_reps: null, reps: 10 }),
      makeSet({ id: "s4", target_min_reps: null, target_max_reps: null, reps: null }),
    ];

    expect(resolveSetPlaceholders(sets)).toEqual([
      { min: 8, max: 12 },
      { min: 8, max: 12 },
      { min: 10, max: null },
      { min: 10, max: null },
    ]);
  });
});

describe("getActiveSetIndex", () => {
  it("returns the first uncompleted set index or -1 when all are done", () => {
    const pending = makeWorkoutExercise({
      sets: [
        makeSet({ id: "s1", completed: true }),
        makeSet({ id: "s2", completed: false }),
        makeSet({ id: "s3", completed: false }),
      ],
    });
    const done = makeWorkoutExercise({
      sets: [makeSet({ id: "s1", completed: true })],
    });

    expect(getActiveSetIndex(pending)).toBe(1);
    expect(getActiveSetIndex(done)).toBe(-1);
  });
});

describe("buildCompleteSetPatch", () => {
  it("falls back to placeholder reps when reps are empty", () => {
    const set = makeSet({ completed: false, weight: 60, reps: null });

    expect(buildCompleteSetPatch(set, 10)).toEqual({ completed: true, reps: 10 });
  });

  it("saves typed weight and reps from draft", () => {
    const set = makeSet({ completed: false, weight: 60, reps: null });

    expect(
      buildCompleteSetPatch(set, 10, { weightText: "62.5", repsText: "12" })
    ).toEqual({
      completed: true,
      weight: 62.5,
      reps: 12,
    });
  });

  it("does not re-send unchanged weight or reps", () => {
    const set = makeSet({ completed: false, weight: 60, reps: 8 });

    expect(
      buildCompleteSetPatch(set, 10, { weightText: "60", repsText: "8" })
    ).toEqual({
      completed: true,
    });
  });
});
