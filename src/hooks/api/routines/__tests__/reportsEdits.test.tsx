import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { useCreateRoutine, useDeleteRoutine, useDuplicateRoutine, useUpdateRoutine } from "..";
import { createRoutine, deleteRoutine, duplicateRoutine, updateRoutine } from "../queries";

jest.mock("../queries", () => ({
  createRoutine: jest.fn(),
  deleteRoutine: jest.fn(),
  duplicateRoutine: jest.fn(),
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

  // S3: the new routine is the change, in the original's split.
  it("duplicating a routine reports the new routine and its split, then refreshes the lists", async () => {
    (duplicateRoutine as jest.Mock).mockResolvedValue({
      id: "r2",
      name: "Push (copia)",
      color: "#fff",
      split_id: "s1",
    });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useDuplicateRoutine(), { wrapper });

    let created: unknown;
    await act(async () => {
      created = await result.current.mutateAsync({ id: "r1", name: "Push (copia)" });
    });

    expect(duplicateRoutine).toHaveBeenCalledWith({ id: "r1", name: "Push (copia)" });
    expect(created).toEqual({ id: "r2", name: "Push (copia)", color: "#fff", split_id: "s1" });
    expect(edits).toEqual([{ splitId: "s1", routineId: "r2" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["splits"] });
  });

  it("a duplicate that fails reports nothing", async () => {
    (duplicateRoutine as jest.Mock).mockRejectedValue(new Error("boom"));
    const { result } = await renderHook(() => useDuplicateRoutine(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ id: "r1", name: "x" }).catch(() => undefined)
    );

    expect(edits).toEqual([]);
  });

  // R4-001: the copy may have been made even if its answer was lost, so the
  // lists refresh after a failure too and show it before the user retries.
  it("a duplicate that fails still refreshes the routines and splits", async () => {
    (duplicateRoutine as jest.Mock).mockRejectedValue(new Error("Network request failed"));
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useDuplicateRoutine(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ id: "r1", name: "x" }).catch(() => undefined)
    );

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["splits"] });
  });
});
