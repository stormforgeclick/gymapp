import { supabase } from "@/lib/supabase";
import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { deleteRoutineExercise } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;

let edits: RoutineEdit[];
let stop: () => void;

beforeEach(() => {
  rpc.mockReset();
  edits = [];
  stop = onRoutineEdit((edit) => edits.push(edit));
});

afterEach(() => stop());

// S2, S7: removing an exercise is a change to its routine. The screen calls the
// query directly (after its undo toast), so the query reports it.
describe("deleteRoutineExercise", () => {
  it("reports the edit once deleted, and still returns the deleted id", async () => {
    rpc.mockResolvedValue({ data: "re-1", error: null });

    await expect(deleteRoutineExercise("re-1")).resolves.toBe("re-1");

    expect(rpc).toHaveBeenCalledWith("delete_routine_exercise", { p_id: "re-1" });
    expect(edits).toEqual([{ routineExerciseId: "re-1" }]);
  });

  it("reports nothing when the delete fails", async () => {
    const error = new Error("boom");
    rpc.mockResolvedValue({ data: null, error });

    await expect(deleteRoutineExercise("re-1")).rejects.toBe(error);
    expect(edits).toEqual([]);
  });
});
