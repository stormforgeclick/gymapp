import type { ProgressSet } from "@/hooks/api/progress/queries";
import { summarizeWorkout } from "@/lib/workoutSummary";
import { makeProgressSession } from "@/test-utils/factories";

const set = (weight: number | null, reps: number): ProgressSet => ({ weight, reps });
const day = (date: number, hour = 10, minute = 0) =>
  new Date(Date.UTC(2026, 10, date, hour, minute)).toISOString();

/** One exercise of one finished workout, the way `get_progress_sessions` returns it. */
const row = (
  workout: string,
  exercise: string,
  finished: string,
  sets: ProgressSet[],
  routine: string | null = "r1"
) =>
  makeProgressSession({
    workout_id: workout,
    routine_id: routine,
    gymbro_exercise_id: exercise,
    name: exercise === "bench" ? "Press banca" : exercise === "pullup" ? "Dominadas" : exercise,
    started_at: finished,
    finished_at: finished,
    sets,
  });

const workout = (
  overrides: Partial<{
    id: string;
    routine_id: string | null;
    started_at: string;
    finished_at: string;
    completed_times: (string | null)[];
  }> = {}
) => ({
  id: "w3",
  routine_id: "r1",
  started_at: day(20, 9, 0),
  finished_at: day(20, 9, 52),
  ...overrides,
});

describe("summarizeWorkout", () => {
  it("counts the minutes from start to finish, rounded", () => {
    const summary = summarizeWorkout([], workout({ started_at: day(20, 9, 0), finished_at: day(20, 9, 52) }));

    expect(summary.durationMinutes).toBe(52);
    expect(
      summarizeWorkout([], workout({ finished_at: new Date(Date.parse(day(20, 9, 0)) + 90_000).toISOString() }))
        .durationMinutes
    ).toBe(2);
  });

  // "Cuenta hasta que tocas "Terminar", no hasta tu última serie."
  it("ends at the last set checked in the workout, not when it was finished", () => {
    const summary = summarizeWorkout(
      [
        // The same list of the whole workout on every row; the earlier workout does not count.
        makeProgressSession({
          workout_id: "w3",
          gymbro_exercise_id: "bench",
          checked_times: [day(20, 9, 10), day(20, 9, 35)],
        }),
        makeProgressSession({
          workout_id: "w1",
          gymbro_exercise_id: "bench",
          checked_times: [day(20, 11, 0)],
        }),
      ],
      workout({ started_at: day(20, 9, 0), finished_at: day(21, 6, 8) })
    );

    expect(summary.durationMinutes).toBe(35);
  });

  it("uses the times of the sets done when the rows have no list of checked sets", () => {
    const summary = summarizeWorkout(
      [
        makeProgressSession({
          workout_id: "w3",
          sets: [
            { weight: 60, reps: 10, completed_at: day(20, 9, 10) },
            { weight: 60, reps: 10, completed_at: day(20, 9, 35) },
          ],
        }),
      ],
      workout({ started_at: day(20, 9, 0), finished_at: day(21, 6, 8) })
    );

    expect(summary.durationMinutes).toBe(35);
  });

  it("ends at the last of the times it is given for the workout's sets", () => {
    const summary = summarizeWorkout(
      [],
      workout({
        started_at: day(20, 9, 0),
        finished_at: day(21, 6, 8),
        completed_times: [day(20, 9, 35), null, day(20, 9, 10)],
      })
    );

    expect(summary.durationMinutes).toBe(35);
  });

  it("ends when the workout was finished when no set has a time", () => {
    const summary = summarizeWorkout(
      [makeProgressSession({ workout_id: "w3", sets: [set(60, 10)] })],
      workout({ started_at: day(20, 9, 0), finished_at: day(20, 9, 52), completed_times: [null] })
    );

    expect(summary.durationMinutes).toBe(52);
  });

  it("adds weight × reps of this workout's sets, leaving out the sets without weight", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(100, 5)]),
        row("w3", "bench", day(20), [set(60, 10), set(70, 8)]),
        row("w3", "pullup", day(20), [set(null, 10), set(0, 5)]),
      ],
      workout()
    );

    expect(summary.volume).toBe(60 * 10 + 70 * 8);
  });

  it("counts the work sets done in this workout", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(100, 5)]),
        row("w3", "bench", day(20), [set(60, 10), set(70, 8)]),
        row("w3", "pullup", day(20), [set(null, 10)]),
      ],
      workout()
    );

    expect(summary.sets).toBe(3);
  });

  it("joins an exercise done twice in the workout into one entry", () => {
    const summary = summarizeWorkout(
      [row("w3", "bench", day(20), [set(60, 10)]), row("w3", "bench", day(20), [set(70, 8)])],
      workout()
    );

    expect(summary.exercises).toHaveLength(1);
    expect(summary.exercises[0]).toMatchObject({ gymbroExerciseId: "bench", name: "Press banca", sets: 2 });
  });

  it("marks a record when the exercise beats every earlier session", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(60, 10)]),
        row("w2", "bench", day(15), [set(65, 10)]),
        row("w3", "bench", day(20), [set(70, 8)]),
      ],
      workout()
    );

    const [bench] = summary.exercises;
    expect(bench).toMatchObject({ metric: "e1rm", isRecord: true, bestSet: set(70, 8) });
    expect(bench.value).toBeCloseTo(70 * (1 + 8 / 30));
    expect(summary.records).toEqual([bench]);
  });

  it("does not mark a record when an earlier session was better", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(80, 10)]),
        row("w2", "bench", day(15), [set(60, 10)]),
        row("w3", "bench", day(20), [set(70, 8)]),
      ],
      workout()
    );

    expect(summary.exercises[0].isRecord).toBe(false);
    expect(summary.records).toEqual([]);
  });

  it("never calls the first session of an exercise a record", () => {
    const summary = summarizeWorkout([row("w3", "bench", day(20), [set(100, 5)])], workout());

    expect(summary.exercises[0]).toMatchObject({ isRecord: false, delta: null });
    expect(summary.records).toEqual([]);
  });

  it("compares each exercise with its previous session, in any routine", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(60, 10)]),
        row("w2", "bench", day(15), [set(60, 5)], "r2"),
        row("w3", "bench", day(20), [set(60, 8)]),
        row("w4", "bench", day(25), [set(100, 10)]),
      ],
      workout()
    );

    const [bench] = summary.exercises;
    // 60×8 against 60×5: 76 against 70 of estimated 1RM. A later session does not count.
    expect(bench.delta).toBeCloseTo(60 * (8 / 30 - 5 / 30));
    expect(bench.isRecord).toBe(false);
  });

  it("skips an earlier session without a value when comparing", () => {
    const summary = summarizeWorkout(
      [
        row("w1", "bench", day(10), [set(60, 10)]),
        row("w2", "bench", day(15), [set(null, 12)]),
        row("w3", "bench", day(20), [set(60, 13)]),
      ],
      workout()
    );

    // 60×13 (86) against 60×10 (80): the session without weight has no 1RM to compare with.
    expect(summary.exercises[0].delta).toBeCloseTo(6);
    expect(summary.exercises[0].isRecord).toBe(true);
  });

  it("measures a bodyweight exercise by its best set of reps", () => {
    const summary = summarizeWorkout(
      [row("w1", "pullup", day(10), [set(null, 8)]), row("w3", "pullup", day(20), [set(null, 10), set(null, 7)])],
      workout()
    );

    expect(summary.exercises[0]).toMatchObject({
      metric: "maxReps",
      value: 10,
      delta: 2,
      isRecord: true,
      bestSet: set(null, 10),
    });
  });

  it("has no value for a weighted exercise done without weight this time", () => {
    const summary = summarizeWorkout(
      [row("w1", "bench", day(10), [set(60, 10)]), row("w3", "bench", day(20), [set(null, 12)])],
      workout()
    );

    expect(summary.exercises[0]).toMatchObject({ metric: "e1rm", value: null, delta: null, isRecord: false });
  });

  it("compares the workout with the latest earlier one of the same routine", () => {
    const summary = summarizeWorkout(
      [
        row("w0", "bench", day(5), [set(50, 10)]),
        row("w1", "bench", day(10), [set(60, 10), set(60, 10)]),
        row("w1", "squat", day(10), [set(100, 5)]),
        row("other", "bench", day(15), [set(200, 10)], "r2"),
        row("w3", "bench", day(20), [set(70, 10), set(70, 10)]),
        row("w4", "bench", day(25), [set(10, 1)]),
      ],
      workout()
    );

    // This one: 1400 kg in 2 sets. The latest earlier one of r1 (w1): 1700 kg in 3 sets.
    expect(summary.previous).toEqual({ volumeDelta: 1400 - 1700, setsDelta: -1 });
  });

  it("has nothing to compare when no earlier workout of the routine exists", () => {
    const summary = summarizeWorkout(
      [row("other", "bench", day(15), [set(60, 10)], "r2"), row("w3", "bench", day(20), [set(70, 10)])],
      workout()
    );

    expect(summary.previous).toBeNull();
  });

  it("has nothing to compare when the workout has no routine", () => {
    const summary = summarizeWorkout(
      [row("w1", "bench", day(10), [set(60, 10)], null), row("w3", "bench", day(20), [set(70, 10)], null)],
      workout({ routine_id: null })
    );

    expect(summary.previous).toBeNull();
  });

  it("still gives the duration of a workout with nothing done, with everything else empty", () => {
    const summary = summarizeWorkout([row("w1", "bench", day(10), [set(60, 10)])], workout());

    expect(summary).toEqual({
      durationMinutes: 52,
      volume: 0,
      sets: 0,
      exercises: [],
      records: [],
      previous: { volumeDelta: -600, setsDelta: -1 },
    });
  });
});
