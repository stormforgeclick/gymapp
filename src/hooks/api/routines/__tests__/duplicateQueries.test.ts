import { supabase } from "@/lib/supabase";
import { duplicateRoutine } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

// S3: the copy is made by the database, with the name the app built.
describe("duplicateRoutine", () => {
  it("sends the routine and the copy's name, and gives the new routine", async () => {
    const row = { id: "r2", name: "Push (copia)", color: "#fff", split_id: "s1" };
    rpc.mockResolvedValueOnce({ data: [row], error: null });

    await expect(duplicateRoutine({ id: "r1", name: "Push (copia)" })).resolves.toEqual(row);
    expect(rpc).toHaveBeenCalledWith("duplicate_routine", {
      p_routine_id: "r1",
      p_name: "Push (copia)",
    });
  });

  it("throws what the database says", async () => {
    const error = { message: "routine not found or not owned" };
    rpc.mockResolvedValueOnce({ data: null, error });

    await expect(duplicateRoutine({ id: "r1", name: "x" })).rejects.toBe(error);
  });
});
