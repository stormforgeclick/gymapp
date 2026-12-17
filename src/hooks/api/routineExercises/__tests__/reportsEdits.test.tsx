import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import {
  useAddRoutineExercise,
  useAddRoutineExercises,
  useReorderRoutineExercises,
  useReplaceRoutineExerciseSets,
  useSwapRoutineExercise,
} from "..";
import {
  addRoutineExercises,
  reorderRoutineExercises,
  replaceRoutineExerciseSets,
  swapRoutineExercise,
} from "../queries";

jest.mock("../queries", () => ({
  addRoutineExercises: jest.fn(),
  reorderRoutineExercises: jest.fn(),
  replaceRoutineExerciseSets: jest.fn(),
  swapRoutineExercise: jest.fn(),
}));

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

// S2, S7: every saved change to a routine's exercises opens or feeds the
// split's editing session; the hooks keep refreshing what they refreshed.
describe("routine exercise changes report the edit once saved", () => {
  it.each([
    [
      "adding exercises",
      () => useAddRoutineExercises("r1"),
      () => (addRoutineExercises as jest.Mock).mockResolvedValue(["re-1"]),
      ["ge-1"],
      ["routines"],
    ],
    [
      "adding one exercise",
      () => useAddRoutineExercise("r1"),
      () => (addRoutineExercises as jest.Mock).mockResolvedValue(["re-1"]),
      "ge-1",
      ["routines"],
    ],
    [
      "reordering",
      () => useReorderRoutineExercises("r1", "es"),
      () => (reorderRoutineExercises as jest.Mock).mockResolvedValue(undefined),
      ["re-2", "re-1"],
      ["routineExercises", "r1"],
    ],
    [
      "swapping",
      () => useSwapRoutineExercise("r1"),
      () => (swapRoutineExercise as jest.Mock).mockResolvedValue(undefined),
      { routineExerciseId: "re-1", gymbroExerciseId: "ge-2" },
      ["routines"],
    ],
    [
      "saving sets",
      () => useReplaceRoutineExerciseSets("r1"),
      () => (replaceRoutineExerciseSets as jest.Mock).mockResolvedValue([]),
      { routineExerciseId: "re-1", sets: [] },
      ["routineExercises", "r1"],
    ],
  ])("%s", async (_name, useHook, succeed, variables, refreshed) => {
    succeed();
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(useHook as () => { mutateAsync: (v: unknown) => Promise<unknown> }, {
      wrapper,
    });

    await act(() => result.current.mutateAsync(variables));

    expect(edits).toEqual([{ routineId: "r1" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: refreshed });
  });

  it("a change that fails to save reports nothing", async () => {
    (swapRoutineExercise as jest.Mock).mockRejectedValue(new Error("boom"));
    const { result } = await renderHook(() => useSwapRoutineExercise("r1"), { wrapper });

    await act(() =>
      result.current
        .mutateAsync({ routineExerciseId: "re-1", gymbroExerciseId: "ge-2" })
        .catch(() => undefined)
    );

    expect(edits).toEqual([]);
  });
});
