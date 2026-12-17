import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { useRoutineCopyUpdate, useUpdateRoutineCopy } from "..";
import { getRoutineCopyUpdate, updateRoutineCopy } from "../queries";

jest.mock("../queries", () => ({
  ...jest.requireActual("../queries"),
  getRoutineCopyUpdate: jest.fn(),
  updateRoutineCopy: jest.fn(),
}));
jest.mock("@/lib/supabase", () => ({ supabase: {} }));

let queryClient: QueryClient;
let edits: RoutineEdit[];
let stop: () => void;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const update = {
  source_routine_id: "src",
  source_changed_at: "2026-12-23T10:00:00.123456+00:00",
  author_id: "u-juan",
  author_user_name: "juan",
  author_first_name: "Juan",
  author_last_name: "Pérez",
};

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

// S9: a copy's update is read under "routines", so any routine change refreshes it.
describe("useRoutineCopyUpdate", () => {
  it("reads the copy's update under the routines key", async () => {
    (getRoutineCopyUpdate as jest.Mock).mockResolvedValue(update);
    const { result } = await renderHook(() => useRoutineCopyUpdate("r1"), { wrapper });

    await waitFor(() => expect(result.current.data).toEqual(update));
    expect(getRoutineCopyUpdate).toHaveBeenCalledWith("r1");
    expect(queryClient.getQueryData(["routines", "copy-update", "r1"])).toEqual(update);
  });

  it("asks nothing without a routine", async () => {
    await renderHook(() => useRoutineCopyUpdate(""), { wrapper });

    expect(getRoutineCopyUpdate).not.toHaveBeenCalled();
  });
});

// S9: updating counts as a change to the copier's split, and refreshes the routine.
describe("useUpdateRoutineCopy", () => {
  it("updates with the source time seen, reports the edit, then refreshes the routine", async () => {
    (updateRoutineCopy as jest.Mock).mockResolvedValue(undefined);
    const order: string[] = [];
    stop();
    stop = onRoutineEdit((edit) => {
      edits.push(edit);
      order.push("edit");
    });
    const invalidate = jest
      .spyOn(queryClient, "invalidateQueries")
      .mockImplementation(async () => {
        order.push("invalidate");
      });
    const { result } = await renderHook(() => useUpdateRoutineCopy(), { wrapper });

    await act(() =>
      result.current.mutateAsync({
        routineId: "r1",
        expectedSourceChangedAt: update.source_changed_at,
      })
    );

    expect(updateRoutineCopy).toHaveBeenCalledWith({
      routineId: "r1",
      expectedSourceChangedAt: update.source_changed_at,
    });
    expect(edits).toEqual([{ routineId: "r1" }]);
    expect(order[0]).toBe("edit");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routineExercises", "r1"] });
  });

  it("when the source changed again it reports nothing and refreshes the banner", async () => {
    (updateRoutineCopy as jest.Mock).mockRejectedValue({ code: "PT409", message: "source routine changed again" });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useUpdateRoutineCopy(), { wrapper });

    await act(() =>
      result.current
        .mutateAsync({ routineId: "r1", expectedSourceChangedAt: "x" })
        .catch(() => undefined)
    );

    expect(edits).toEqual([]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines", "copy-update", "r1"] });
  });

  it("any other failure reports nothing and leaves the cache alone", async () => {
    (updateRoutineCopy as jest.Mock).mockRejectedValue(new Error("boom"));
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useUpdateRoutineCopy(), { wrapper });

    await act(() =>
      result.current
        .mutateAsync({ routineId: "r1", expectedSourceChangedAt: "x" })
        .catch(() => undefined)
    );

    expect(edits).toEqual([]);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
