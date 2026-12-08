import { supabase } from "@/lib/supabase";
import { swapRoutineExercise } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn() } }));

const from = supabase.from as unknown as jest.Mock;

/** Stands in for `from("routine_exercises").update(...).eq(...).select(...)`. */
const stubUpdate = (result: { data: unknown; error: unknown }) => {
  const select = jest.fn().mockResolvedValue(result);
  const eq = jest.fn(() => ({ select }));
  const update = jest.fn(() => ({ eq }));
  from.mockReturnValue({ update });
  return { update, eq, select };
};

describe("swapRoutineExercise", () => {
  beforeEach(() => from.mockReset());

  it("changes only the exercise of that routine exercise, keeping the row", async () => {
    const { update, eq, select } = stubUpdate({ data: [{ id: "re-1" }], error: null });

    await expect(swapRoutineExercise("re-1", "gx-9")).resolves.toBeUndefined();

    expect(from).toHaveBeenCalledWith("routine_exercises");
    expect(update).toHaveBeenCalledWith({ gymbro_exercise_id: "gx-9" });
    expect(eq).toHaveBeenCalledWith("id", "re-1");
    expect(select).toHaveBeenCalledWith("id");
  });

  it("throws the database error", async () => {
    const error = new Error("boom");
    stubUpdate({ data: null, error });

    await expect(swapRoutineExercise("re-1", "gx-9")).rejects.toBe(error);
  });

  // Row level security hides a row the user doesn't own: the update then changes nothing.
  it("throws when no row was changed", async () => {
    stubUpdate({ data: [], error: null });

    await expect(swapRoutineExercise("re-1", "gx-9")).rejects.toThrow(
      "Routine exercise re-1 not found or not owned"
    );
  });
});
