import { supabase } from "@/lib/supabase";
import { makeProgressSession } from "@/test-utils/factories";
import { getProgressSessions } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;

describe("getProgressSessions", () => {
  beforeEach(() => rpc.mockReset());

  it("asks the database for the sessions in the language it is given", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    await getProgressSessions("en");

    expect(rpc).toHaveBeenCalledWith("get_progress_sessions", { p_language: "en" });
  });

  it("returns the sessions the database answers, in the order it answers them", async () => {
    const sessions = [
      makeProgressSession({ workout_id: "w-1" }),
      makeProgressSession({ workout_id: "w-2", sets: [{ weight: null, reps: 12 }] }),
    ];
    rpc.mockResolvedValue({ data: sessions, error: null });

    await expect(getProgressSessions("es")).resolves.toEqual(sessions);
  });

  it("returns an empty list when the database answers nothing", async () => {
    rpc.mockResolvedValue({ data: null, error: null });

    await expect(getProgressSessions("es")).resolves.toEqual([]);
  });

  it("throws the error the database answers, so the screen can offer to retry", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("boom") });

    await expect(getProgressSessions("es")).rejects.toThrow("boom");
  });
});
