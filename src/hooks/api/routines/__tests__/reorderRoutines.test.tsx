import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { onRoutineEdit, type RoutineEdit } from "@/lib/splitEditing";
import { useReorderRoutines } from "..";
import { reorderRoutines, type Routine } from "../queries";
import { reorderSplitRoutines } from "../cache";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;

const routine = (id: string, splitId: string): Routine => ({
  id,
  name: id,
  color: "#fff",
  quantity: 0,
  tags: [],
  split_id: splitId,
});

// All the user's routines, as get_routines gives them: two splits mixed.
const list = [routine("a", "s1"), routine("x", "s2"), routine("b", "s1"), routine("c", "s1")];
const names = (routines: Routine[] | undefined) => routines?.map((r) => r.id).join(",");

let queryClient: QueryClient;
let edits: RoutineEdit[];
let stop: () => void;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  rpc.mockReset();
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  edits = [];
  stop = onRoutineEdit((edit) => edits.push(edit));
});

afterEach(() => {
  stop();
  queryClient.clear();
});

// S2: the order of a split's routines is saved by the database.
describe("reorderRoutines", () => {
  it("sends the split and its routines in their new order", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: null });

    await expect(reorderRoutines("s1", ["b", "a"])).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("reorder_routines", { p_split_id: "s1", p_ids: ["b", "a"] });
  });

  it("throws what the database says", async () => {
    const error = { message: "ids must be exactly the active routines of the split" };
    rpc.mockResolvedValueOnce({ data: null, error });

    await expect(reorderRoutines("s1", ["a"])).rejects.toBe(error);
  });
});

describe("reorderSplitRoutines", () => {
  it("puts the split's routines in the new order, in the places they had; others stay", () => {
    expect(names(reorderSplitRoutines(list, "s1", ["c", "a", "b"]))).toBe("c,x,a,b");
  });

  it("leaves the list as it is when the ids are not exactly the split's routines", () => {
    expect(reorderSplitRoutines(list, "s1", ["c", "a"])).toBe(list);
    expect(reorderSplitRoutines(list, "s1", ["c", "a", "zz"])).toBe(list);
  });
});

// S2: the new order shows at once, is rolled back on error and counts in "Editando".
describe("useReorderRoutines", () => {
  const key = ["routines", "es"];

  it("shows the new order right away, reports the split once saved and refreshes", async () => {
    queryClient.setQueryData(key, list);
    queryClient.setQueryData(["routines", "en"], list);
    let resolve!: (value: unknown) => void;
    rpc.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useReorderRoutines(), { wrapper });

    let done!: Promise<void>;
    await act(async () => {
      done = result.current.mutateAsync({ splitId: "s1", ids: ["c", "b", "a"] });
    });

    expect(names(queryClient.getQueryData(key))).toBe("c,x,b,a");
    expect(names(queryClient.getQueryData(["routines", "en"]))).toBe("c,x,b,a");
    expect(edits).toEqual([]);

    await act(async () => {
      resolve({ data: null, error: null });
      await done;
    });

    expect(rpc).toHaveBeenCalledWith("reorder_routines", { p_split_id: "s1", p_ids: ["c", "b", "a"] });
    expect(edits).toEqual([{ splitId: "s1" }]);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
  });

  it("puts the saved order back and reports nothing when saving fails", async () => {
    queryClient.setQueryData(key, list);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "boom" } });
    const { result } = await renderHook(() => useReorderRoutines(), { wrapper });

    await act(() =>
      result.current.mutateAsync({ splitId: "s1", ids: ["c", "b", "a"] }).catch(() => undefined)
    );

    expect(names(queryClient.getQueryData(key))).toBe("a,x,b,c");
    expect(edits).toEqual([]);
  });
});
