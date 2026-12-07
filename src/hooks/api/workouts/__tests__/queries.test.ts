import { supabase } from "@/lib/supabase";
import { addWorkoutSet, getWorkout } from "../queries";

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

  it("saves a new set as normal when nothing says otherwise", async () => {
    const insert = stubInsert({ data: created, error: null });

    await addWorkoutSet({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ set_type: "normal" }));
  });

  // Undoing a delete has to bring back the type the set had.
  it("saves the set with the type it is given", async () => {
    const insert = stubInsert({ data: { ...created, set_type: "warmup" }, error: null });

    await addWorkoutSet({
      workoutExerciseId: "we-1",
      position: 3,
      weight: 50,
      reps: 8,
      setType: "warmup",
    });

    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ set_type: "warmup" }));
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
