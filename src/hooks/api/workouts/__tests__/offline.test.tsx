import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as Crypto from "expo-crypto";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import {
  useAddWorkoutExercise,
  useAddWorkoutSet,
  useDeleteWorkoutSet,
  useDiscardWorkout,
  useFinishWorkout,
  useUpdateWorkoutSet,
  useWorkoutSync,
} from "..";
import type { WorkoutExercise } from "../queries";

jest.mock("@/lib/supabase", () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), auth: { getSession: jest.fn() } },
}));
// Ids are made on the phone; the test decides which.
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));

const from = supabase.from as unknown as jest.Mock;
const rpc = supabase.rpc as unknown as jest.Mock;
const getSession = supabase.auth.getSession as unknown as jest.Mock;
const signedIn = { data: { session: { user: { id: "u1" } } }, error: null };
const randomUUID = Crypto.randomUUID as jest.Mock;

/** What reached the database, in order. */
let calls: unknown[][];
/** Every answer of the database waits for this, so a test can hold the network. */
let gate: Promise<void>;
/** Answers of the database for the next inserts, in order; then they work. */
let insertErrors: object[];
/** Answers of the database for the next updates, in order; then they work. */
let updateErrors: object[];

const answer = <T,>(value: T) => gate.then(() => value);

const hold = () => {
  let release!: () => void;
  gate = new Promise<void>((resolve) => (release = resolve));
  return () => release();
};

const stubDatabase = () => {
  from.mockImplementation((table: string) => ({
    insert: (payload: object) => {
      calls.push(["insert", table, payload]);
      const error = insertErrors.shift();
      return {
        select: () => ({
          single: () => answer(error ? { data: null, error } : { data: payload, error: null }),
        }),
      };
    },
    update: (patch: object) => ({
      eq: (_column: string, id: string) => {
        calls.push(["update", table, id, patch]);
        const error = updateErrors.shift();
        // Awaited as is, or reading back the rows it changed (none: the set was not changed).
        return Object.assign(answer({ error: error ?? null }), {
          select: () => answer(error ? { data: null, error } : { data: [{ id }], error: null }),
        });
      },
    }),
    delete: () => ({
      eq: (_column: string, id: string) => {
        calls.push(["delete", table, id]);
        return Object.assign(answer({ error: null }), {
          select: () => answer({ data: [{ id }], error: null }),
        });
      },
    }),
  }));
  rpc.mockImplementation((name: string, args: { p_id?: string }) => {
    calls.push(["rpc", name, args]);
    return answer({ data: args.p_id ?? null, error: null });
  });
};

const keyEs = ["workoutExercises", "w1", "es"];
const keyEn = ["workoutExercises", "w1", "en"];

const exercise = () =>
  makeWorkoutExercise({
    id: "we-1",
    sets: [
      makeSet({ id: "s1", position: 1, weight: 40, reps: 10 }),
      makeSet({ id: "s2", position: 2, weight: 40, reps: 10 }),
    ],
  });

const goOffline = () => act(async () => onlineManager.setOnline(false));
const goOnline = () => act(async () => onlineManager.setOnline(true));

describe("a workout without connection", () => {
  // A cache keeps a timer per query (its gcTime); clearing it lets Jest exit.
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const sets = (key = keyEs) => client.getQueryData<WorkoutExercise[]>(key)?.[0].sets ?? [];

  const onRefused = jest.fn();
  const setup = () =>
    renderHook(
      () => ({
        update: useUpdateWorkoutSet("w1"),
        add: useAddWorkoutSet("w1"),
        remove: useDeleteWorkoutSet("w1"),
        addExercise: useAddWorkoutExercise("w1"),
        finish: useFinishWorkout("w1"),
        discard: useDiscardWorkout(),
        sync: useWorkoutSync("w1", onRefused),
      }),
      { wrapper }
    );

  beforeEach(() => {
    calls = [];
    gate = Promise.resolve();
    insertErrors = [];
    updateErrors = [];
    getSession.mockReset();
    getSession.mockResolvedValue(signedIn);
    from.mockReset();
    rpc.mockReset();
    randomUUID.mockReset();
    onRefused.mockReset();
    stubDatabase();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(keyEs, [exercise()]);
    client.setQueryData(keyEn, [exercise()]);
  });

  // Still mounted here: the hooks hear the connection and the cache change.
  afterEach(async () => {
    await act(async () => {
      onlineManager.setOnline(true);
      client.clear();
    });
  });

  it("keeps a change made offline on screen, waiting, without an error", async () => {
    const onError = jest.fn();
    const { result } = await setup();
    await goOffline();

    await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }, { onError }));

    expect(calls).toEqual([]);
    expect(onError).not.toHaveBeenCalled();
    expect(sets()[0].reps).toBe(9);
    // The table shows the change whatever the language it was read in.
    expect(sets(keyEn)[0].reps).toBe(9);
    expect(client.getMutationCache().getAll()[0].state.isPaused).toBe(true);
  });

  it("sends the changes once back online, one at a time and in the order they were made", async () => {
    const { result } = await setup();
    await goOffline();
    await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
    await act(async () => result.current.remove.mutate("s2"));
    const release = hold();

    await goOnline();
    await waitFor(() => expect(calls).toHaveLength(1));

    expect(calls[0]).toEqual(["update", "workout_sets", "s1", { reps: 9 }]);
    await act(async () => release());
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual(["delete", "workout_sets", "s2"]);
  });

  it("gives a new set its id on the phone, so a later change reaches it", async () => {
    randomUUID.mockReturnValue("new-set");
    const { result } = await setup();
    await goOffline();

    await act(() =>
      result.current.add.mutate({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
    );
    expect(sets().map((set) => set.id)).toEqual(["s1", "s2", "new-set"]);
    await act(async () => result.current.update.mutate({ setId: "new-set", patch: { completed: true } }));
    await goOnline();

    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls).toEqual([
      [
        "insert",
        "workout_sets",
        {
          id: "new-set",
          workout_exercise_id: "we-1",
          position: 3,
          weight: 50,
          reps: 8,
          completed: false,
        },
      ],
      ["update", "workout_sets", "new-set", { completed: true }],
    ]);
    expect(sets()[2]).toMatchObject({ id: "new-set", completed: true });
  });

  // The first try may have reached the database before the connection dropped.
  it("counts a set the database already has as saved", async () => {
    randomUUID.mockReturnValue("new-set");
    insertErrors = [
      { code: "23505", message: 'duplicate key value violates unique constraint "workout_sets_pkey"' },
    ];
    const onError = jest.fn();
    const { result } = await setup();

    await act(() =>
      result.current.add.mutateAsync(
        { workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 },
        { onError }
      )
    );

    expect(onError).not.toHaveBeenCalled();
    expect(sets().map((set) => set.id)).toEqual(["s1", "s2", "new-set"]);
  });

  it("still fails when another set has that position, and takes the set off the table", async () => {
    randomUUID.mockReturnValue("new-set");
    insertErrors = [
      {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "workout_sets_workout_exercise_id_position_key"',
      },
    ];
    const { result } = await setup();

    await act(() =>
      expect(
        result.current.add.mutateAsync({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
      ).rejects.toMatchObject({ code: "23505" })
    );

    expect(sets().map((set) => set.id)).toEqual(["s1", "s2"]);
  });

  it("tries again a change that could not reach the server instead of failing", async () => {
    randomUUID.mockReturnValue("new-set");
    insertErrors = [{ code: "", message: "TypeError: Network request failed" }];
    const onError = jest.fn();
    const { result } = await setup();

    await act(() =>
      result.current.add.mutateAsync(
        { workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 },
        { onError }
      )
    );

    expect(calls).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
    expect(sets().map((set) => set.id)).toEqual(["s1", "s2", "new-set"]);
  });

  it("sends the id of an exercise added offline, so sending it twice adds it once", async () => {
    randomUUID.mockReturnValue("we-new");
    const { result } = await setup();
    await goOffline();

    await act(async () => result.current.addExercise.mutate("ge-9"));
    await goOnline();

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual([
      "rpc",
      "add_workout_exercise",
      { p_workout_id: "w1", p_gymbro_exercise_id: "ge-9", p_id: "we-new" },
    ]);
  });

  it("finishes only after the changes waiting before it are saved", async () => {
    const { result } = await setup();
    const release = hold();

    await act(async () => result.current.update.mutate({ setId: "s1", patch: { completed: true } }));
    await act(async () => result.current.finish.mutate("w1"));
    await waitFor(() => expect(calls).toHaveLength(1));

    expect(calls[0][0]).toBe("update");
    await act(async () => release());
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toEqual(["rpc", "finish_workout", { p_workout_id: "w1" }]);
  });

  it("drops the changes still waiting when the workout is discarded", async () => {
    const { result } = await setup();
    await goOffline();
    await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
    await act(async () => result.current.remove.mutate("s2"));

    await act(async () => result.current.discard.mutate("w1"));
    await goOnline();

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls).toEqual([["delete", "workouts", "w1"]]);
    await waitFor(() => expect(result.current.sync.pending).toBe(0));
  });

  describe("refused changes", () => {
    const finished = { code: "P0001", message: "Finished workout sets cannot be modified" };
    const table = (key = keyEs) => sets(key).map((set) => [set.id, set.weight, set.reps]);

    // For example, the workout was finished on another phone meanwhile.
    it("puts every refused queued change back", async () => {
      updateErrors = [finished, finished, finished];
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { weight: 99 } }));
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 77 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(3));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(table()).toEqual([
        ["s1", 40, 10],
        ["s2", 40, 10],
      ]);
      expect(table(keyEn)).toEqual([
        ["s1", 40, 10],
        ["s2", 40, 10],
      ]);
    });

    it("puts back the saved value when two refused changes edited the same field", async () => {
      updateErrors = [finished, finished];
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 8 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(table()).toEqual([
        ["s1", 40, 10],
        ["s2", 40, 10],
      ]);
    });

    it("keeps a later change of the same field that was saved", async () => {
      updateErrors = [finished];
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 8 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(sets()[0].reps).toBe(8);
    });

    it("brings back a refused delete with the values of a refused edit before it", async () => {
      updateErrors = [finished];
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { reps: 7 } }));
      await act(async () => result.current.remove.mutate("s2"));
      expect(table()).toEqual([["s1", 40, 10]]);
      const deleteRefused = { code: "P0001", message: "Finished workout sets cannot be deleted" };
      const base = from.getMockImplementation()!;
      from.mockImplementation((name: string) => ({
        ...base(name),
        delete: () => ({
          eq: (_column: string, id: string) => {
            calls.push(["delete", name, id]);
            return Promise.resolve({ error: deleteRefused });
          },
        }),
      }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(table()).toEqual([
        ["s1", 40, 10],
        ["s2", 40, 10],
      ]);
    });

    it("takes a refused new set off the table and keeps the changes saved after it", async () => {
      randomUUID.mockReturnValue("new-set");
      insertErrors = [{ code: "42501", message: "new row violates row-level security policy" }];
      const { result } = await setup();
      await goOffline();
      await act(async () =>
        result.current.add.mutate({ workoutExerciseId: "we-1", position: 3, weight: 50, reps: 8 })
      );
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { reps: 7 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(table()).toEqual([
        ["s1", 40, 10],
        ["s2", 40, 7],
      ]);
    });

    // The set may be gone, or belong to another account: nothing changed, so it was refused.
    it("refuses a change to a set the database does not show", async () => {
      from.mockImplementation(() => ({
        update: () => ({ eq: () => ({ select: () => Promise.resolve({ data: [], error: null }) }) }),
      }));
      const { result } = await setup();

      await act(() =>
        expect(
          result.current.update.mutateAsync({ setId: "s1", patch: { reps: 9 } })
        ).rejects.toThrow("Workout set s1 was not updated")
      );

      expect(sets()[0].reps).toBe(10);
    });

    it("tells the screen once, when the queue is done, that changes were refused", async () => {
      updateErrors = [finished, finished];
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { weight: 41 } }));

      await goOnline();

      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      await waitFor(() => expect(onRefused).toHaveBeenCalledTimes(1));
    });

    // It did not wait: the screen already told the person with its own message.
    it("tells the screen nothing when a change made online is refused at once", async () => {
      updateErrors = [finished];
      const onError = jest.fn();
      const { result } = await setup();

      await act(async () =>
        result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }, { onError })
      );

      await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      await act(async () => {});
      expect(onRefused).not.toHaveBeenCalled();
    });

    it("tells the screen nothing when every change is saved", async () => {
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(1));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(onRefused).not.toHaveBeenCalled();
    });
  });

  // A server down for a moment is not a refusal: the change waits and is tried again.
  it.each([
    ["a server error page", { message: "<html>502 Bad Gateway</html>", code: "", status: 502 }],
    ["a timeout", { message: "TimeoutError: signal timed out", code: "" }],
    ["too many requests", { message: "Too Many Requests", code: "", status: 429 }],
  ])("tries again after %s instead of putting the change back", async (_name, error) => {
    updateErrors = [error];
    const onError = jest.fn();
    const { result } = await setup();

    await act(() =>
      result.current.update.mutateAsync({ setId: "s1", patch: { reps: 9 } }, { onError })
    );

    expect(calls).toHaveLength(2);
    expect(onError).not.toHaveBeenCalled();
    expect(sets()[0].reps).toBe(9);
  });

  // The session ran out: the change waits for the person to sign in again.
  it("holds a change while signed out and sends it once signed in", async () => {
    getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    const onError = jest.fn();
    const { result } = await setup();

    await act(() =>
      result.current.update.mutateAsync({ setId: "s1", patch: { reps: 9 } }, { onError })
    );

    expect(calls).toEqual([["update", "workout_sets", "s1", { reps: 9 }]]);
    expect(getSession).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
    expect(sets()[0].reps).toBe(9);
  });

  describe("sync state", () => {
    it("counts the changes waiting while offline", async () => {
      const { result } = await setup();
      await goOffline();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.remove.mutate("s2"));

      await waitFor(() =>
        expect(result.current.sync).toEqual({ isOnline: false, pending: 2, uploading: false })
      );
    });

    it("says it is uploading once back online, until everything is saved", async () => {
      const { result } = await setup();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      // The screen showed the change waiting before the connection came back.
      await waitFor(() => expect(result.current.sync.pending).toBe(1));
      const release = hold();

      await goOnline();

      await waitFor(() =>
        expect(result.current.sync).toEqual({ isOnline: true, pending: 1, uploading: true })
      );
      await act(async () => release());
      await waitFor(() =>
        expect(result.current.sync).toEqual({ isOnline: true, pending: 0, uploading: false })
      );
    });

    // A change saved right away online is not worth a message.
    it("says nothing about a change sent while online", async () => {
      const { result } = await setup();
      hold();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await waitFor(() => expect(result.current.sync.pending).toBe(1));
      expect(result.current.sync).toEqual({ isOnline: true, pending: 1, uploading: false });
    });
  });
});
