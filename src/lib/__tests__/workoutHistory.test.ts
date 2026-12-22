import type { ProgressSet } from "@/hooks/api/progress/queries";
import { NO_TOTALS, durationMinutes, totalsByWorkout } from "@/lib/workoutHistory";
import { makeProgressSession } from "@/test-utils/factories";

const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });
const row = (workout: string, exercise: string, sets: ProgressSet[]) =>
  makeProgressSession({ workout_id: workout, gymbro_exercise_id: exercise, sets });

describe("totalsByWorkout", () => {
  it("adds up the sets and the volume of every exercise of each workout", () => {
    const totals = totalsByWorkout([
      row("w1", "bench", [set(60, 10), set(70, 8)]),
      row("w1", "squat", [set(100, 5)]),
      row("w2", "bench", [set(80, 5)]),
    ]);

    expect(totals.get("w1")).toEqual({ sets: 3, volume: 60 * 10 + 70 * 8 + 100 * 5 });
    expect(totals.get("w2")).toEqual({ sets: 1, volume: 400 });
  });

  // Bodyweight sets are work done, but they carry no load to add to the volume.
  it("counts sets without weight but leaves them out of the volume", () => {
    const totals = totalsByWorkout([row("w1", "pullup", [set(null, 10), set(0, 8), set(20, 5)])]);

    expect(totals.get("w1")).toEqual({ sets: 3, volume: 100 });
  });

  it("knows nothing of a workout with no rows", () => {
    expect(totalsByWorkout([]).get("w1")).toBeUndefined();
  });

  it("offers zero sets and volume for a workout with nothing done", () => {
    expect(NO_TOTALS).toEqual({ sets: 0, volume: 0 });
  });
});

describe("durationMinutes", () => {
  it("counts the minutes from start to finish, rounded", () => {
    expect(durationMinutes("2026-11-20T09:00:00Z", "2026-11-20T09:52:20Z")).toBe(52);
    expect(durationMinutes("2026-11-20T09:00:00Z", "2026-11-20T09:52:40Z")).toBe(53);
  });

  it("never goes below zero when the clock was off", () => {
    expect(durationMinutes("2026-11-20T10:00:00Z", "2026-11-20T09:00:00Z")).toBe(0);
  });

  // "Cuenta hasta que tocas "Terminar", no hasta tu última serie."
  it("ends at the last set checked, not when the workout was finished", () => {
    expect(
      durationMinutes("2026-11-20T09:00:00Z", "2026-11-20T09:52:00Z", [
        "2026-11-20T09:10:00Z",
        "2026-11-20T09:35:00Z",
        null,
        "2026-11-20T09:20:00Z",
      ])
    ).toBe(35);
  });

  it("ends when the workout was finished when no set has a time", () => {
    expect(durationMinutes("2026-11-20T09:00:00Z", "2026-11-20T09:52:00Z", [])).toBe(52);
    expect(durationMinutes("2026-11-20T09:00:00Z", "2026-11-20T09:52:00Z", [null, undefined])).toBe(52);
  });

  // "Uno dice 1,268 min y sus series ocuparon 35."
  it("gives 35 minutes to a workout finished 1,268 minutes after it started whose sets took 35", () => {
    const start = Date.parse("2026-11-20T09:00:00Z");
    const minutes = (count: number) => new Date(start + count * 60_000).toISOString();

    expect(
      durationMinutes(minutes(0), minutes(1268), [minutes(3), minutes(20), minutes(35)])
    ).toBe(35);
  });
});
