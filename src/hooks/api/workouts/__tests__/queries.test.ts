import { supabase } from "@/lib/supabase";
import {
  HISTORY_PAGE_SIZE,
  addWorkoutSet,
  discardWorkout,
  getWorkout,
  getWorkoutHistory,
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
    expect(select).toHaveBeenCalledWith("id, position, weight, reps, completed");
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

    await expect(getWorkoutHistory(null)).resolves.toEqual(rows);

    expect(from).toHaveBeenCalledWith("workouts");
    expect(builder.select).toHaveBeenCalledWith("id, routine_id, started_at, finished_at");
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
