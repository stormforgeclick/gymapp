import { supabase } from "@/lib/supabase";
import {
  HISTORY_PAGE_SIZE,
  addWorkoutSet,
  discardWorkout,
  getWorkout,
  getWorkoutHistory,
  updateWorkoutSet,
} from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn() } }));

const from = supabase.from as unknown as jest.Mock;

/** Stands in for `from("workout_sets").insert(...).select(...).single()`. */
const stubInsert = (result: { data: unknown; error: unknown }) => {
  const single = jest.fn().mockResolvedValue(result);
  const select = jest.fn(() => ({ single }));
  const insert = jest.fn(() => ({ select }));
  from.mockReturnValue({ insert });
  return insert;
};

const created = { id: "new", position: 3, weight: 50, reps: 8, completed: false };

describe("updateWorkoutSet", () => {
  /** Stands in for `from("workout_sets").update(...).eq("id", ...).select(...)`. */
  const stubUpdate = (result: { data: unknown; error: unknown; status?: number }) => {
    const select = jest.fn().mockResolvedValue(result);
    const eq = jest.fn(() => ({ select }));
    const update = jest.fn(() => ({ eq }));
    from.mockReturnValue({ update });
    return { update, eq, select };
  };

  beforeEach(() => from.mockReset());

  it("changes the set with that id and answers the row as the database saved it", async () => {
    const saved = { id: "s1", weight: 82.56, reps: 9, completed: false, completed_at: null };
    const { update, eq, select } = stubUpdate({ data: [saved], error: null });

    await expect(updateWorkoutSet("s1", { weight: 82.555 })).resolves.toEqual(saved);

    expect(from).toHaveBeenCalledWith("workout_sets");
    expect(update).toHaveBeenCalledWith({ weight: 82.555 });
    expect(eq).toHaveBeenCalledWith("id", "s1");
    expect(select).toHaveBeenCalledWith("id, weight, reps, completed, completed_at");
  });

  // Row level security hides a set of another account: nothing changes and no error comes back.
  it("fails when no row was changed", async () => {
    stubUpdate({ data: [], error: null });

    await expect(updateWorkoutSet("s1", { reps: 9 })).rejects.toThrow(
      "Workout set s1 was not updated"
    );
  });

  it("fails with the database error and its HTTP status", async () => {
    const error = { code: "P0001", message: "Finished workout sets cannot be modified" };
    stubUpdate({ data: null, error, status: 400 });

    await expect(updateWorkoutSet("s1", { reps: 9 })).rejects.toEqual({ ...error, status: 400 });
  });
});

describe("addWorkoutSet", () => {
  beforeEach(() => from.mockReset());

  it("saves the set in the exercise and position it was given", async () => {
    const insert = stubInsert({ data: created, error: null });

    await addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 });

    expect(from).toHaveBeenCalledWith("workout_sets");
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ workout_exercise_id: "we-1", position: 3, weight: 50, reps: 8 })
    );
  });

  // Sets have no type: the app must work on a database without the type column.
  it("sends and reads only the set's own columns, with no type", async () => {
    const single = jest.fn().mockResolvedValue({ data: created, error: null });
    const select = jest.fn(() => ({ single }));
    const insert = jest.fn(() => ({ select }));
    from.mockReturnValue({ insert });

    await addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 });

    expect(insert).toHaveBeenCalledWith({
      workout_exercise_id: "we-1",
      position: 3,
      weight: 50,
      reps: 8,
      completed: false,
    });
    expect(select).toHaveBeenCalledWith("id, position, weight, reps, completed, completed_at");
  });

  // Undoing a delete brings the set back with the time it was checked.
  it("sends the time a set was checked when it is given", async () => {
    const insert = stubInsert({ data: { ...created, completed: true }, error: null });

    await addWorkoutSet({
      workoutExerciseId: "we-1",
      position: 3,
      weight: 50,
      reps: 8,
      completed: true,
      completed_at: "2026-11-20T09:15:00.000Z",
    });

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ completed: true, completed_at: "2026-11-20T09:15:00.000Z" })
    );
  });

  it("saves a new set as pending when nothing says otherwise", async () => {
    const insert = stubInsert({ data: created, error: null });

    await addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ completed: false }));
  });

  // Undoing a delete has to bring back a set that was already marked done.
  it("saves the set as done when it is given as done", async () => {
    const insert = stubInsert({ data: { ...created, completed: true }, error: null });

    await addWorkoutSet({
      workoutExerciseId: "we-1",
      position: 3,
      weight: 50,
      reps: 8,
      completed: true,
    });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ completed: true }));
  });

  it("returns the saved set, still without planned reps", async () => {
    stubInsert({ data: created, error: null });

    await expect(
      addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
    ).resolves.toEqual({ ...created, target_min_reps: null, target_max_reps: null });
  });

  it("throws the error the database answers, so the caller can say it failed", async () => {
    stubInsert({ data: null, error: new Error("boom") });

    await expect(
      addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
    ).rejects.toThrow("boom");
  });

  // An id made on the phone lets later changes point at the set before it is saved.
  it("sends the id it is given", async () => {
    const insert = stubInsert({ data: { ...created, id: "set-uuid" }, error: null });

    await addWorkoutSet({ id: "set-uuid", workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 });

    expect(insert).toHaveBeenCalledWith({
      id: "set-uuid",
      workout_exercise_id: "we-1",
      position: 3,
      weight: 50,
      reps: 8,
      completed: false,
    });
  });

  // Sent again after a lost answer: the first try saved it.
  it("answers the set when the database already has that id", async () => {
    stubInsert({
      data: null,
      error: { code: "23505", message: 'duplicate key value violates unique constraint "workout_sets_pkey"' },
    });

    await expect(
      addWorkoutSet({ id: "set-uuid", workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
    ).resolves.toEqual({
      id: "set-uuid",
      position: 3,
      weight: 50,
      reps: 8,
      completed: false,
      completed_at: null,
      target_min_reps: null,
      target_max_reps: null,
    });
  });

  it("still fails when another set has that position", async () => {
    const error = {
      code: "23505",
      message: 'duplicate key value violates unique constraint "workout_sets_workout_exercise_id_position_key"',
    };
    stubInsert({ data: null, error });

    await expect(
      addWorkoutSet({ id: "set-uuid", workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
    ).rejects.toBe(error);
  });
});

/** Stands in for `from("workouts").select(...).eq(...).maybeSingle()`. */
const stubSelect = (result: { data: unknown; error: unknown }) => {
  const maybeSingle = jest.fn().mockResolvedValue(result);
  const eq = jest.fn(() => ({ maybeSingle }));
  const select = jest.fn(() => ({ eq }));
  from.mockReturnValue({ select });
  return { select, eq };
};

describe("getWorkout", () => {
  beforeEach(() => from.mockReset());

  const row = {
    id: "w1",
    routine_id: "r1",
    started_at: "2026-11-20T09:00:00Z",
    finished_at: "2026-11-20T09:52:00Z",
  };

  it("reads the times and routine of the workout with that id", async () => {
    const { select, eq } = stubSelect({ data: row, error: null });

    await expect(getWorkout("w1")).resolves.toEqual(row);

    expect(from).toHaveBeenCalledWith("workouts");
    expect(select).toHaveBeenCalledWith("id, routine_id, started_at, finished_at");
    expect(eq).toHaveBeenCalledWith("id", "w1");
  });

  // Another person's workout is hidden by the database, so it reads as missing.
  it("answers null when there is no such workout", async () => {
    stubSelect({ data: null, error: null });

    await expect(getWorkout("nope")).resolves.toBeNull();
  });

  it("throws the error the database answers", async () => {
    stubSelect({ data: null, error: new Error("boom") });

    await expect(getWorkout("w1")).rejects.toThrow("boom");
  });
});

/**
 * Stands in for `from("workouts").select(...)` followed by any filters, an order
 * and a limit: every step returns the same builder and the limit answers.
 */
const stubHistory = (result: { data: unknown; error: unknown }) => {
  const builder: Record<"select" | "not" | "lt" | "order" | "limit", jest.Mock> = {
    select: jest.fn(() => builder),
    not: jest.fn(() => builder),
    lt: jest.fn(() => builder),
    order: jest.fn(() => builder),
    limit: jest.fn().mockResolvedValue(result),
  };
  from.mockReturnValue(builder);
  return builder;
};

describe("getWorkoutHistory", () => {
  beforeEach(() => from.mockReset());

  const rows = [
    { id: "w2", routine_id: "r1", started_at: "2026-11-22T09:00:00Z", finished_at: "2026-11-22T10:00:00Z" },
    { id: "w1", routine_id: null, started_at: "2026-11-20T09:00:00Z", finished_at: "2026-11-20T10:00:00Z" },
  ];

  it("reads the times and routine of the workouts", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await expect(getWorkoutHistory(null)).resolves.toEqual(
      rows.map((row) => ({ ...row, completed_times: [] }))
    );

    expect(from).toHaveBeenCalledWith("workouts");
    expect(builder.select).toHaveBeenCalledWith(
      "id, routine_id, started_at, finished_at, workout_exercises(workout_sets(completed_at))"
    );
  });

  // The day of each workout is the day most of its sets were checked.
  it("reads when each set of each workout was checked, leaving out the sets without a time", async () => {
    stubHistory({
      data: [
        {
          ...rows[0],
          workout_exercises: [
            { workout_sets: [{ completed_at: "2026-11-22T09:10:00+00:00" }, { completed_at: null }] },
            { workout_sets: [{ completed_at: "2026-11-22T09:30:00+00:00" }] },
          ],
        },
        { ...rows[1], workout_exercises: [] },
      ],
      error: null,
    });

    await expect(getWorkoutHistory(null)).resolves.toEqual([
      { ...rows[0], completed_times: ["2026-11-22T09:10:00+00:00", "2026-11-22T09:30:00+00:00"] },
      { ...rows[1], completed_times: [] },
    ]);
  });

  // A workout still open is not history yet.
  it("reads only finished workouts", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await getWorkoutHistory(null);

    expect(builder.not).toHaveBeenCalledWith("finished_at", "is", null);
  });

  it("reads the latest finished first", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await getWorkoutHistory(null);

    expect(builder.order).toHaveBeenCalledWith("finished_at", { ascending: false });
  });

  it("reads one page of 30 workouts", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await getWorkoutHistory(null);

    expect(HISTORY_PAGE_SIZE).toBe(30);
    expect(builder.limit).toHaveBeenCalledWith(30);
  });

  it("starts from the latest workout when there is no cursor", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await getWorkoutHistory(null);

    expect(builder.lt).not.toHaveBeenCalled();
  });

  it("continues with the workouts finished before the cursor", async () => {
    const builder = stubHistory({ data: rows, error: null });

    await getWorkoutHistory("2026-11-20T10:00:00Z");

    expect(builder.lt).toHaveBeenCalledWith("finished_at", "2026-11-20T10:00:00Z");
  });

  it("answers an empty page when there is nothing more", async () => {
    stubHistory({ data: null, error: null });

    await expect(getWorkoutHistory(null)).resolves.toEqual([]);
  });

  it("throws the error the database answers", async () => {
    stubHistory({ data: null, error: new Error("boom") });

    await expect(getWorkoutHistory(null)).rejects.toThrow("boom");
  });
});

/** Stands in for `from("workouts").delete().eq("id", ...).select("id")`. */
const stubDelete = (result: { data: unknown; error: unknown }) => {
  const select = jest.fn().mockResolvedValue(result);
  const eq = jest.fn(() => ({ select }));
  const del = jest.fn(() => ({ eq }));
  from.mockReturnValue({ delete: del });
  return { del, eq, select };
};

describe("discardWorkout", () => {
  beforeEach(() => from.mockReset());

  it("deletes the workout with that id and asks which rows went", async () => {
    const { del, eq, select } = stubDelete({ data: [{ id: "w-1" }], error: null });

    await expect(discardWorkout("w-1")).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledWith("workouts");
    expect(del).toHaveBeenCalledTimes(1);
    expect(eq).toHaveBeenCalledWith("id", "w-1");
    expect(select).toHaveBeenCalledWith("id");
  });

  // A database that doesn't let the user delete it (for example one without the
  // policy for finished workouts) deletes nothing and reports no error. Saying it
  // was deleted would leave it counting in Progress.
  it("fails when nothing was deleted", async () => {
    stubDelete({ data: [], error: null });

    await expect(discardWorkout("w-1")).rejects.toThrow("Workout w-1 was not deleted");
  });

  it("fails with the database error", async () => {
    const error = new Error("network down");
    stubDelete({ data: null, error });

    await expect(discardWorkout("w-1")).rejects.toBe(error);
  });
});
