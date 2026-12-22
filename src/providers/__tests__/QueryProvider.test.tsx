import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager, type QueryClient, useIsRestoring } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useAddWorkoutSet, useUpdateWorkoutSet } from "@/hooks/api/workouts";
import type { WorkoutExercise } from "@/hooks/api/workouts/queries";
import { PERSIST_KEY } from "@/lib/persist";
import { createQueryClient } from "@/lib/queryClient";
import { supabase } from "@/lib/supabase";
import * as Crypto from "expo-crypto";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import { QueryProvider } from "../QueryProvider";

// The phone's storage is native; its package ships an in-memory stand-in.
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: jest.fn(),
    auth: { getSession: () => Promise.resolve({ data: { session: {} }, error: null }) },
  },
}));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));

const from = supabase.from as unknown as jest.Mock;

const keyEs = ["workoutExercises", "w1", "es"];

const stored = async () => {
  const raw = await AsyncStorage.getItem(PERSIST_KEY);
  return raw ? JSON.parse(raw) : null;
};

describe("QueryProvider", () => {
  const clients: QueryClient[] = [];
  const newClient = () => {
    const client = createQueryClient();
    clients.push(client);
    return client;
  };
  const wrapperFor = (client: QueryClient) => {
    const Wrapper = ({ children }: { children: ReactNode }) => (
      <QueryProvider client={client}>{children}</QueryProvider>
    );
    return Wrapper;
  };

  // Opens the app with that client and waits until what was saved is back.
  const open = async (client: QueryClient) => {
    const view = await renderHook(
      () => ({ update: useUpdateWorkoutSet("w1"), restoring: useIsRestoring() }),
      { wrapper: wrapperFor(client) }
    );
    await waitFor(() => expect(view.result.current.restoring).toBe(false));
    return view;
  };

  // The first session: a workout in progress, with one change made offline.
  const closeWithAPendingChange = async () => {
    const before = newClient();
    const view = await open(before);
    await act(async () => {
      before.setQueryData(["activeWorkout"], { id: "w1", routine_id: null, started_at: "x" });
      before.setQueryData(["routines", "es"], []);
      before.setQueryData(keyEs, [
        makeWorkoutExercise({ id: "we-1", sets: [makeSet({ id: "s1", reps: 10 })] }),
      ]);
    });
    await act(async () => onlineManager.setOnline(false));
    await act(async () => view.result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
    // Writes to the phone are throttled, so the save can take a moment.
    await waitFor(async () => expect((await stored())?.clientState.mutations).toHaveLength(1), {
      timeout: 3000,
    });
    await view.unmount();
    before.clear();
  };

  let eq: jest.Mock;

  beforeEach(async () => {
    await AsyncStorage.clear();
    // An update reads back the row it changed.
    eq = jest.fn((_column: string, id: string) => ({
      select: () => Promise.resolve({ data: [{ id }], error: null }),
    }));
    from.mockReset();
    from.mockReturnValue({ update: () => ({ eq }) });
  });

  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
    onlineManager.setOnline(true);
  });

  it("keeps on the phone only the workout, Home's routines and splits, and the changes waiting", async () => {
    await closeWithAPendingChange();

    const { clientState } = await stored();
    expect(clientState.queries.map((query: { queryKey: unknown }) => query.queryKey)).toEqual([
      ["activeWorkout"],
      ["routines", "es"],
      keyEs,
    ]);
    expect(clientState.mutations[0]).toMatchObject({
      mutationKey: ["workout", "updateSet"],
      scope: { id: "workout:w1" },
      state: { variables: { workoutId: "w1", setId: "s1", patch: { reps: 9 } } },
    });
  });

  // S3: opened offline, Home shows the routines it last saw.
  it("brings back the routines and splits Home last saw when the app opens offline", async () => {
    const before = newClient();
    const view = await open(before);
    const routines = [{ id: "r1", name: "Empuje", color: "#C8FF00", quantity: 3, tags: [], split_id: "s1" }];
    const splits = [{ id: "s1", name: "PPL", is_active: true }];
    await act(async () => {
      before.setQueryData(["routines", "es"], routines);
      before.setQueryData(["splits"], splits);
      // Not something Home needs to open offline.
      before.setQueryData(["lastWorkouts"], []);
    });
    await waitFor(
      async () =>
        expect(
          (await stored())?.clientState.queries.map((query: { queryKey: unknown }) => query.queryKey)
        ).toEqual([
          ["routines", "es"],
          ["splits"],
        ]),
      { timeout: 3000 }
    );
    await view.unmount();
    before.clear();
    await act(async () => onlineManager.setOnline(false));

    const after = newClient();
    await open(after);

    expect(after.getQueryData(["routines", "es"])).toEqual(routines);
    expect(after.getQueryData(["splits"])).toEqual(splits);
    // Kept in memory as long as the save, so the next save still has them.
    expect(after.getQueryCache().find({ queryKey: ["routines", "es"] })?.gcTime).toBe(Infinity);
    expect(after.getQueryCache().find({ queryKey: ["splits"] })?.gcTime).toBe(Infinity);
  });

  // Nothing of the first session is in memory: only what was saved on the phone.
  it("sends a change that was waiting when the app was closed, once it opens again", async () => {
    await closeWithAPendingChange();
    await act(async () => onlineManager.setOnline(true));

    const after = newClient();
    await open(after);

    await waitFor(() => expect(eq).toHaveBeenCalledWith("id", "s1"));
    expect(from).toHaveBeenCalledWith("workout_sets");
    expect(after.getQueryData<WorkoutExercise[]>(keyEs)?.[0].sets[0].reps).toBe(9);
  });

  it("keeps a restored change waiting while still offline", async () => {
    await closeWithAPendingChange();

    const after = newClient();
    await open(after);

    expect(eq).not.toHaveBeenCalled();
    expect(after.getQueryData<WorkoutExercise[]>(keyEs)?.[0].sets[0].reps).toBe(9);
    await act(async () => onlineManager.setOnline(true));
    await waitFor(() => expect(eq).toHaveBeenCalledWith("id", "s1"));
  });

  // A change logged offline is never lost to the age of the save.
  it("sends a change saved on the phone long ago", async () => {
    await closeWithAPendingChange();
    const save = await stored();
    await AsyncStorage.setItem(
      PERSIST_KEY,
      JSON.stringify({ ...save, timestamp: Date.now() - 1000 * 60 * 60 * 24 - 1 })
    );
    await act(async () => onlineManager.setOnline(true));

    const after = newClient();
    await open(after);

    await waitFor(() => expect(eq).toHaveBeenCalledWith("id", "s1"));
    expect(after.getQueryData<WorkoutExercise[]>(keyEs)?.[0].sets[0].reps).toBe(9);
  });

  it("replays an add then an edit of that new set, in order, after a restart", async () => {
    (Crypto.randomUUID as jest.Mock).mockReturnValue("n1");
    const order: string[] = [];
    from.mockReturnValue({
      update: () => ({
        eq: (_column: string, id: string) => {
          order.push(`update:${id}`);
          return { select: () => Promise.resolve({ data: [{ id }], error: null }) };
        },
      }),
      insert: (payload: { id: string }) => ({
        select: () => ({
          single: () => {
            order.push(`insert:${payload.id}`);
            return Promise.resolve({ data: payload, error: null });
          },
        }),
      }),
    });
    const before = newClient();
    const view = await renderHook(
      () => ({
        update: useUpdateWorkoutSet("w1"),
        add: useAddWorkoutSet("w1"),
        restoring: useIsRestoring(),
      }),
      { wrapper: wrapperFor(before) }
    );
    await waitFor(() => expect(view.result.current.restoring).toBe(false));
    await act(async () => {
      before.setQueryData(["activeWorkout"], { id: "w1", routine_id: null, started_at: "x" });
      before.setQueryData(keyEs, [
        makeWorkoutExercise({ id: "we-1", sets: [makeSet({ id: "s1", position: 1 })] }),
      ]);
    });
    await act(async () => onlineManager.setOnline(false));
    await act(async () =>
      view.result.current.add.mutate({ workoutExerciseId: "we-1", position: 2, weight: 50, reps: 8 })
    );
    await act(async () =>
      view.result.current.update.mutate({ setId: "n1", patch: { completed: true } })
    );
    await waitFor(async () => expect((await stored())?.clientState.mutations).toHaveLength(2), {
      timeout: 3000,
    });
    await view.unmount();
    before.clear();
    await act(async () => onlineManager.setOnline(true));

    const after = newClient();
    await open(after);

    await waitFor(() => expect(order).toEqual(["insert:n1", "update:n1"]));
    expect(
      after.getQueryData<WorkoutExercise[]>(keyEs)?.[0].sets.map((set) => [set.id, set.completed])
    ).toEqual([
      ["s1", false],
      ["n1", true],
    ]);
  });
});
