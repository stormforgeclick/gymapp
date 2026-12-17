import { supabase } from "@/lib/supabase";
import { getRoutineCopyUpdate, isCopySourceChanged, updateRoutineCopy } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

beforeEach(() => rpc.mockReset());

// S9: the banner shows only when the database says the copy has an update.
describe("getRoutineCopyUpdate", () => {
  it("gives the update of the copy, or null when it has none", async () => {
    const row = { source_routine_id: "src", source_changed_at: "t" };
    rpc.mockResolvedValueOnce({ data: [row], error: null });
    await expect(getRoutineCopyUpdate("r1")).resolves.toEqual(row);
    expect(rpc).toHaveBeenCalledWith("get_routine_copy_update", { p_routine_id: "r1" });

    rpc.mockResolvedValueOnce({ data: [], error: null });
    await expect(getRoutineCopyUpdate("r1")).resolves.toBeNull();
  });

  it("throws what the database says", async () => {
    const error = { message: "boom" };
    rpc.mockResolvedValueOnce({ data: null, error });
    await expect(getRoutineCopyUpdate("r1")).rejects.toBe(error);
  });
});

describe("updateRoutineCopy", () => {
  it("sends the copy and the source time the app saw", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await updateRoutineCopy({ routineId: "r1", expectedSourceChangedAt: "t" });
    expect(rpc).toHaveBeenCalledWith("update_routine_copy", {
      p_routine_id: "r1",
      p_expected_source_changed_at: "t",
    });
  });

  it("sends back the source time exactly as read, microseconds included", async () => {
    // The database compares it to the microsecond: a Date (milliseconds) would
    // make it another version, always refused.
    const sourceChangedAt = "2026-12-23T10:00:00.123456+00:00";
    rpc.mockResolvedValueOnce({
      data: [{ source_routine_id: "src", source_changed_at: sourceChangedAt }],
      error: null,
    });
    const update = await getRoutineCopyUpdate("r1");
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await updateRoutineCopy({ routineId: "r1", expectedSourceChangedAt: update!.source_changed_at });
    expect(rpc).toHaveBeenLastCalledWith("update_routine_copy", {
      p_routine_id: "r1",
      p_expected_source_changed_at: "2026-12-23T10:00:00.123456+00:00",
    });
  });

  it("throws what the database says", async () => {
    const error = { code: "PT409", message: "source routine changed again" };
    rpc.mockResolvedValueOnce({ data: null, error });
    await expect(
      updateRoutineCopy({ routineId: "r1", expectedSourceChangedAt: "t" })
    ).rejects.toBe(error);
  });
});

describe("isCopySourceChanged", () => {
  it("is the PT409 refusal only", () => {
    expect(isCopySourceChanged({ code: "PT409" })).toBe(true);
    expect(isCopySourceChanged({ code: "P0001" })).toBe(false);
    expect(isCopySourceChanged(new Error("PT409"))).toBe(false);
    expect(isCopySourceChanged(null)).toBe(false);
  });
});
