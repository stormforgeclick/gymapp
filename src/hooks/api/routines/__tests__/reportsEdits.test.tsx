import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { useCreateRoutine, useDeleteRoutine, useUpdateRoutine } from "..";
import { createRoutine, deleteRoutine, updateRoutine } from "../queries";

jest.mock("../queries", () => ({
  createRoutine: jest.fn(),
  deleteRoutine: jest.fn(),
  updateRoutine: jest.fn(),
}));

let queryClient: QueryClient;
let edits: RoutineEdit[];
let stop: () => void;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

const routine = { id: "r1", name: "Push", color: "#fff", quantity: 0, tags: [], split_id: "s1" };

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

// S2, S7: adding, renaming/recoloring and archiving a routine are changes to its split.
describe("routine changes report the edit once saved", () => {
  it("creating a routine reports its split", async () => {
    (createRoutine as jest.Mock).mockResolvedValue(routine);
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useCreateRoutine(), { wrapper });

    await act(() => result.current.mutateAsync({ name: "Push", color: "#fff", splitId: "s1" }));

    expect(edits).toEqual([{ splitId: "s1", routineId: "r1" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["splits"] });
  });

  it("renaming or recoloring a routine reports its split", async () => {
    (updateRoutine as jest.Mock).mockResolvedValue({ ...routine, name: "Empuje" });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useUpdateRoutine(), { wrapper });

    await act(() => result.current.mutateAsync({ id: "r1", name: "Empuje", color: "#fff" }));

    expect(edits).toEqual([{ splitId: "s1", routineId: "r1" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
  });

  // Reported before the lists refresh, so the routine's split can still be found.
  it("archiving a routine reports it before refreshing the lists", async () => {
    (deleteRoutine as jest.Mock).mockResolvedValue("r1");
    const order: string[] = [];
    stop();
    stop = onRoutineEdit((edit) => {
      edits.push(edit);
      order.push("edit");
    });
    jest.spyOn(queryClient, "invalidateQueries").mockImplementation(async () => {
      order.push("invalidate");
    });
    const { result } = await renderHook(() => useDeleteRoutine(), { wrapper });

    await act(() => result.current.mutateAsync("r1"));

    expect(edits).toEqual([{ routineId: "r1" }]);
    expect(order).toEqual(["edit", "invalidate", "invalidate", "invalidate"]);
  });

  it("a change that fails to save reports nothing", async () => {
    (updateRoutine as jest.Mock).mockRejectedValue(new Error("boom"));
    const { result } = await renderHook(() => useUpdateRoutine(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ id: "r1", name: "x", color: "#fff" }).catch(() => undefined)
    );

    expect(edits).toEqual([]);
  });
});
