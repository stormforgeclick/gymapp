import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import { useDeleteFinishedSet, useDeleteFinishedWorkout, useEditFinishedSet } from "..";
import type { WorkoutExercise, WorkoutRow } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn() } }));

const from = supabase.from as unknown as jest.Mock;

/** A pending answer from the database, settled by the test. */
const deferred = () => {
  let resolve!: (value: { error: Error | null }) => void;
  const promise = new Promise<{ error: Error | null }>((r) => (resolve = r));
  return { promise, resolve };
};

/**
 * Stands in for `from(table).update(...).eq(...)` and `from(table).delete().eq(...)`.
 * A workout's delete also reads back the deleted rows with `.select("id")`: one row
 * when it worked.
 */
const stubTable = (answer: Promise<{ error: Error | null }>) => {
  const deleted = answer.then(({ error }) => ({ data: error ? null : [{ id: "w1" }], error }));
  const select = jest.fn(() => deleted);
  const eq = jest.fn(() => Object.assign(answer, { select }));
  const update = jest.fn(() => ({ eq }));
  const remove = jest.fn(() => ({ eq }));
  from.mockReturnValue({ update, delete: remove });
  return { eq, update, remove, select };
};

const key = ["workoutExercises", "w1", "es"];
const historyKey = ["workoutHistory"];

const logged = () => [
  makeWorkoutExercise({
    id: "we-1",
    sets: [
      makeSet({ id: "s1", position: 1, weight: 60, reps: 10, completed: true }),
      makeSet({ id: "s2", position: 2, weight: 60, reps: 8, completed: true }),
    ],
  }),
];

const historyRow = (id: string): WorkoutRow => ({
  id,
  routine_id: null,
  started_at: "2026-11-20T09:00:00.000Z",
  finished_at: "2026-11-20T10:00:00.000Z",
});

describe("finished workout edits", () => {
  // A cache keeps a timer per query (its gcTime); clearing it lets Jest exit.
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const sets = () => client.getQueryData<WorkoutExercise[]>(key)?.[0].sets ?? [];
  const isStale = (queryKey: readonly unknown[]) => client.getQueryState(queryKey)?.isInvalidated;

  beforeEach(() => {
    from.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(key, logged());
    client.setQueryData(["progress", "es"], []);
    client.setQueryData(historyKey, { pages: [[historyRow("w1"), historyRow("w2")]], pageParams: [null] });
  });
  afterEach(() => client.clear());

  describe("useEditFinishedSet", () => {
    it("shows the correction at once and saves it", async () => {
      const answer = deferred();
      const { update, eq } = stubTable(answer.promise);
      const { result } = await renderHook(() => useEditFinishedSet("w1", "es"), { wrapper });

      await act(async () => {
        result.current.mutate({ setId: "s1", patch: { weight: 62.5 } });
      });

      await waitFor(() => expect(sets()[0].weight).toBe(62.5));
      expect(from).toHaveBeenCalledWith("workout_sets");
      expect(update).toHaveBeenCalledWith({ weight: 62.5 });
      expect(eq).toHaveBeenCalledWith("id", "s1");

      await act(async () => answer.resolve({ error: null }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(sets()[0]).toMatchObject({ weight: 62.5, reps: 10, completed: true });
    });

    it("puts the set back as it was when the save fails", async () => {
      stubTable(Promise.resolve({ error: new Error("refused") }));
      const { result } = await renderHook(() => useEditFinishedSet("w1", "es"), { wrapper });

      await expect(
        act(() => result.current.mutateAsync({ setId: "s1", patch: { reps: 12 } }))
      ).rejects.toThrow("refused");

      expect(sets()[0]).toMatchObject({ weight: 60, reps: 10 });
    });

    // The Progress numbers and the history rows are computed from the sets.
    it("marks the progress and the history as stale once it settles", async () => {
      stubTable(Promise.resolve({ error: null }));
      const { result } = await renderHook(() => useEditFinishedSet("w1", "es"), { wrapper });

      await act(() => result.current.mutateAsync({ setId: "s1", patch: { weight: 62.5 } }));

      expect(isStale(["progress", "es"])).toBe(true);
      expect(isStale(historyKey)).toBe(true);
    });

    it("marks them as stale after a failure too", async () => {
      stubTable(Promise.resolve({ error: new Error("refused") }));
      const { result } = await renderHook(() => useEditFinishedSet("w1", "es"), { wrapper });

      await expect(
        act(() => result.current.mutateAsync({ setId: "s1", patch: { weight: 62.5 } }))
      ).rejects.toThrow("refused");

      await waitFor(() => expect(isStale(["progress", "es"])).toBe(true));
      expect(isStale(historyKey)).toBe(true);
    });
  });

  describe("useDeleteFinishedSet", () => {
    it("removes the set at once and deletes it", async () => {
      const answer = deferred();
      const { remove, eq } = stubTable(answer.promise);
      const { result } = await renderHook(() => useDeleteFinishedSet("w1", "es"), { wrapper });

      await act(async () => {
        result.current.mutate("s2");
      });

      await waitFor(() => expect(sets().map((set) => set.id)).toEqual(["s1"]));
      expect(from).toHaveBeenCalledWith("workout_sets");
      expect(remove).toHaveBeenCalled();
      expect(eq).toHaveBeenCalledWith("id", "s2");

      await act(async () => answer.resolve({ error: null }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      expect(sets().map((set) => set.id)).toEqual(["s1"]);
    });

    it("brings the set back when the delete fails", async () => {
      stubTable(Promise.resolve({ error: new Error("refused") }));
      const { result } = await renderHook(() => useDeleteFinishedSet("w1", "es"), { wrapper });

      await expect(act(() => result.current.mutateAsync("s2"))).rejects.toThrow("refused");

      expect(sets().map((set) => set.id)).toEqual(["s1", "s2"]);
    });

    it("marks the progress and the history as stale once it settles", async () => {
      stubTable(Promise.resolve({ error: null }));
      const { result } = await renderHook(() => useDeleteFinishedSet("w1", "es"), { wrapper });

      await act(() => result.current.mutateAsync("s2"));

      expect(isStale(["progress", "es"])).toBe(true);
      expect(isStale(historyKey)).toBe(true);
    });
  });

  describe("useDeleteFinishedWorkout", () => {
    const historyIds = () =>
      client
        .getQueryData<{ pages: WorkoutRow[][] }>(historyKey)
        ?.pages.flat()
        .map((row) => row.id);

    it("takes the workout out of the history at once and deletes it", async () => {
      const answer = deferred();
      const { remove, eq, select } = stubTable(answer.promise);
      const { result } = await renderHook(() => useDeleteFinishedWorkout(), { wrapper });

      await act(async () => {
        result.current.mutate("w1");
      });

      await waitFor(() => expect(historyIds()).toEqual(["w2"]));
      expect(from).toHaveBeenCalledWith("workouts");
      expect(remove).toHaveBeenCalled();
      expect(eq).toHaveBeenCalledWith("id", "w1");
      expect(select).toHaveBeenCalledWith("id");

      await act(async () => answer.resolve({ error: null }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
    });

    it("puts the workout back in the history when the delete fails", async () => {
      stubTable(Promise.resolve({ error: new Error("refused") }));
      const { result } = await renderHook(() => useDeleteFinishedWorkout(), { wrapper });

      await expect(act(() => result.current.mutateAsync("w1"))).rejects.toThrow("refused");

      expect(historyIds()).toEqual(["w1", "w2"]);
    });

    it("marks the progress, the history and the last workouts as stale once it settles", async () => {
      client.setQueryData(["lastWorkouts"], []);
      stubTable(Promise.resolve({ error: null }));
      const { result } = await renderHook(() => useDeleteFinishedWorkout(), { wrapper });

      await act(() => result.current.mutateAsync("w1"));

      expect(isStale(["progress", "es"])).toBe(true);
      expect(isStale(historyKey)).toBe(true);
      expect(isStale(["lastWorkouts"])).toBe(true);
    });
  });
});
