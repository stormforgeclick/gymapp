import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { useMoveRoutine } from "..";
import { moveRoutineToSplit } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("../queries", () => ({ moveRoutineToSplit: jest.fn() }));

let queryClient: QueryClient;
let edits: RoutineEdit[];
let stop: () => void;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  jest.clearAllMocks();
  edits = [];
  stop = onRoutineEdit((edit) => edits.push(edit));
});

afterEach(() => {
  stop();
  queryClient.clear();
});

// S2, S7: moving a routine takes it out of one split and adds it to another.
describe("moving a routine reports the edit once saved", () => {
  it("reports the split it left (before the lists refresh) and the one it went to", async () => {
    (moveRoutineToSplit as jest.Mock).mockResolvedValue(undefined);
    const order: string[] = [];
    stop();
    stop = onRoutineEdit((edit) => {
      edits.push(edit);
      order.push("edit");
    });
    jest.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      order.push("invalidate");
    });
    const { result } = await renderHook(() => useMoveRoutine(), { wrapper });

    await act(() => result.current.mutateAsync({ routineId: "r1", splitId: "s2" }));

    expect(moveRoutineToSplit).toHaveBeenCalledWith("r1", "s2");
    expect(edits).toEqual([{ routineId: "r1" }, { splitId: "s2", routineId: "r1" }]);
    expect(order).toEqual(["edit", "edit", "invalidate", "invalidate"]);
  });

  it("a move that fails reports nothing", async () => {
    (moveRoutineToSplit as jest.Mock).mockRejectedValue(new Error("boom"));
    const { result } = await renderHook(() => useMoveRoutine(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ routineId: "r1", splitId: "s2" }).catch(() => undefined)
    );

    expect(edits).toEqual([]);
  });
});
