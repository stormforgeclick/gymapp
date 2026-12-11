import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as Crypto from "expo-crypto";
import type { ReactNode } from "react";

import { DiscardedWorkoutError } from "@/lib/errors";
import { reportError, setErrorReporter } from "@/lib/report";
import { supabase } from "@/lib/supabase";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import {
  useAddWorkoutExercise,
  useAddWorkoutSet,
  useDeleteWorkoutSet,
  useDiscardWorkout,
  useFinishWorkout,
  useUpdateWorkoutSet,
  useWorkoutExercises,
  useWorkoutSync,
} from "..";
import { registerWorkoutOffline, STUCK_AFTER_FAILURES } from "../offline";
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
/** Answers of the database for the next deletes, in order; then they work. */
let deleteErrors: object[];
/** Whether a delete finds the row (a delete of nothing is not an error for the database). */
let deleteFindsRow: boolean;

const answer = <T,>(value: T) => gate.then(() => value);

/** A row as the database keeps it: a weight is `numeric(8,2)`, so it is rounded to hundredths. */
const stored = <T extends object>(row: T): T => {
  const { weight } = row as { weight?: unknown };
  return typeof weight === "number" ? { ...row, weight: Math.round(weight * 100) / 100 } : row;
};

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
          single: () => answer(error ? { data: null, error } : { data: stored(payload), error: null }),
        }),
      };
    },
    update: (patch: object) => ({
      eq: (_column: string, id: string) => {
        calls.push(["update", table, id, patch]);
        const error = updateErrors.shift();
        // Awaited as is, or reading back the row it changed, as the database saved it.
        return Object.assign(answer({ error: error ?? null }), {
          select: () =>
            answer(error ? { data: null, error } : { data: [stored({ id, ...patch })], error: null }),
        });
      },
    }),
    delete: () => ({
      eq: (_column: string, id: string) => {
        calls.push(["delete", table, id]);
        const error = deleteErrors.shift();
        return Object.assign(answer({ error: error ?? null }), {
          select: () =>
            answer(
              error
                ? { data: null, error }
                : { data: deleteFindsRow ? [{ id }] : [], error: null }
            ),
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
    deleteErrors = [];
    deleteFindsRow = true;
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
      ["update", "workout_sets", "new-set", { completed: true, completed_at: expect.any(String) }],
    ]);
    expect(sets()[2]).toMatchObject({ id: "new-set", completed: true });
  });

  // The day of a workout is the day most of its sets were checked, so a set keeps
  // the moment it was checked on the phone, not the moment it reached the server.
  it("sends the time a set was checked offline with the check, not the time it is sent", async () => {
    const { result } = await setup();
    await goOffline();

    const before = Date.now();
    await act(async () => result.current.update.mutate({ setId: "s1", patch: { completed: true } }));
    const checked = Date.now();
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 30)));
    await goOnline();

    await waitFor(() => expect(calls).toHaveLength(1));
    const [, , id, patch] = calls[0] as [string, string, string, { completed: boolean; completed_at: string }];
    expect(id).toBe("s1");
    expect(patch).toEqual({ completed: true, completed_at: expect.any(String) });
    expect(Date.parse(patch.completed_at)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(patch.completed_at)).toBeLessThanOrEqual(checked);
    expect(sets()[0]).toMatchObject({ completed: true, completed_at: patch.completed_at });
  });

  it("clears the time when a set is unchecked", async () => {
    const { result } = await setup();

    await act(async () => result.current.update.mutate({ setId: "s1", patch: { completed: false } }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(["update", "workout_sets", "s1", { completed: false, completed_at: null }]);
    expect(sets()[0]).toMatchObject({ completed: false, completed_at: null });
  });

  it("sends no time with a change that does not check or uncheck the set", async () => {
    const { result } = await setup();

    await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 45, reps: 8 } }));

    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual(["update", "workout_sets", "s1", { weight: 45, reps: 8 }]);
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

  describe("discarding the workout", () => {
    const networkDown = { code: "", message: "TypeError: Network request failed" };
    const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

    // The app thinks it is online, but the delete does not get through: nothing typed is lost.
    it("keeps the changes still waiting when the discard fails, and sends them later", async () => {
      updateErrors = [networkDown];
      const onError = jest.fn();
      const { result } = await setup();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { reps: 8 } }));
      // The first try failed; it is tried again in a moment.
      await waitFor(() => expect(calls).toHaveLength(1));
      deleteErrors = [networkDown];

      await act(async () => result.current.discard.mutate("w1", { onError }));

      await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
      expect(result.current.sync.pending).toBe(2);
      expect(sets().map((set) => set.reps)).toEqual([9, 8]);
      await waitFor(
        () => expect(calls).toContainEqual(["update", "workout_sets", "s2", { reps: 8 }]),
        { timeout: 4000 }
      );
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(calls).toContainEqual(["update", "workout_sets", "s1", { reps: 9 }]);
    });

    it("drops the changes still waiting once the discard is saved, and sends none after it", async () => {
      updateErrors = [networkDown];
      const { result } = await setup();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.remove.mutate("s2"));
      await waitFor(() => expect(calls).toHaveLength(1));

      await act(() => result.current.discard.mutateAsync("w1"));

      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      // Past the moment the failed change would have been tried again.
      await wait(1500);
      expect(calls).toEqual([
        ["update", "workout_sets", "s1", { reps: 9 }],
        ["delete", "workouts", "w1"],
      ]);
    });
  });

  // The table is on screen (its query is mounted), so an invalidation reads the workout again.
  describe("reading the workout again", () => {
    let reads: number;
    const finished = { code: "P0001", message: "Finished workout sets cannot be modified" };

    const setupOnScreen = async () => {
      const hooks = await setup();
      await renderHook(() => useWorkoutExercises("w1", "es"), { wrapper });
      // The first read, as the screen opens.
      await waitFor(() => expect(reads).toBe(1));
      return hooks;
    };

    beforeEach(() => {
      reads = 0;
      rpc.mockImplementation((name: string, args: { p_id?: string }) => {
        if (name === "get_workout_exercises") {
          reads += 1;
          return answer({ data: [exercise()], error: null });
        }
        calls.push(["rpc", name, args]);
        return answer({ data: args.p_id ?? null, error: null });
      });
      client.clear();
      // Reconnecting reads it again on its own; only the reads after the changes count here.
      client = new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnReconnect: false } },
      });
      client.setQueryData(keyEs, [exercise()]);
    });

    // `numeric(8,2)`: the database keeps 82.56, and the table must show it without reading it all again.
    it("shows the value the database saved for an edit saved at once, without reading the workout", async () => {
      const { result } = await setupOnScreen();

      await act(() => result.current.update.mutateAsync({ setId: "s1", patch: { weight: 82.555 } }));
      await act(async () => {});

      expect(sets()[0].weight).toBe(82.56);
      expect(reads).toBe(1);
    });

    it("shows the values the database saved for a new set saved at once, without reading the workout", async () => {
      randomUUID.mockReturnValue("new-set");
      const { result } = await setupOnScreen();

      await act(() =>
        result.current.add.mutateAsync({ workoutExerciseId: "we-1", position: 3, weight: 82.555, reps: 8 })
      );
      await act(async () => {});

      expect(sets()[2]).toMatchObject({ id: "new-set", weight: 82.56, reps: 8 });
      expect(reads).toBe(1);
    });

    // Later changes win: the first save's answer must not undo what was typed after it.
    it("keeps a later edit of the same field when the first edit's saved value comes back", async () => {
      const { result } = await setupOnScreen();
      const releaseFirst = hold();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 82.555 } }));
      await waitFor(() => expect(calls).toHaveLength(1));
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 90 } }));
      const releaseSecond = hold();

      await act(async () => releaseFirst());

      // The first is saved; the second is on its way, not yet answered.
      await waitFor(() => expect(calls).toHaveLength(2));
      expect(sets()[0].weight).toBe(90);
      await act(async () => releaseSecond());
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
    });

    it("does not read the workout again after a change saved at once while online", async () => {
      const { result } = await setupOnScreen();

      await act(() => result.current.update.mutateAsync({ setId: "s1", patch: { reps: 9 } }));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      await act(async () => {});

      expect(calls).toEqual([["update", "workout_sets", "s1", { reps: 9 }]]);
      expect(reads).toBe(1);
    });

    it("reads the workout once after a change queued offline is saved", async () => {
      const { result } = await setupOnScreen();
      await goOffline();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(async () => result.current.update.mutate({ setId: "s2", patch: { reps: 8 } }));

      await goOnline();

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      await waitFor(() => expect(reads).toBe(2));
      await act(async () => {});
      expect(reads).toBe(2);
    });

    it("reads the workout once after a change that was tried again is saved", async () => {
      updateErrors = [{ code: "", message: "TypeError: Network request failed" }];
      const { result } = await setupOnScreen();

      await act(() => result.current.update.mutateAsync({ setId: "s1", patch: { reps: 9 } }));

      expect(calls).toHaveLength(2);
      await waitFor(() => expect(reads).toBe(2));
    });

    // After a refusal only the database can be trusted.
    it("still reads the workout again after a change made online is refused", async () => {
      updateErrors = [finished];
      const { result } = await setupOnScreen();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await waitFor(() => expect(reads).toBe(2));
    });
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

    // What the database saved for the first edit (82.56, not the 82.555 typed) is what comes back.
    it("puts back what the database saved when a later edit of the same field is refused", async () => {
      updateErrors = [undefined as unknown as object, finished];
      const { result } = await setup();
      const releaseFirst = hold();
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 82.555 } }));
      await waitFor(() => expect(calls).toHaveLength(1));
      await act(async () => result.current.update.mutate({ setId: "s1", patch: { weight: 90 } }));

      await act(async () => releaseFirst());

      await waitFor(() => expect(calls).toHaveLength(2));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(table()).toEqual([
        ["s1", 82.56, 10],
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
        expect(result.current.sync).toEqual({ isOnline: false, pending: 2, uploading: false, stuck: false })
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
        expect(result.current.sync).toEqual({ isOnline: true, pending: 1, uploading: true, stuck: false })
      );
      await act(async () => release());
      await waitFor(() =>
        expect(result.current.sync).toEqual({ isOnline: true, pending: 0, uploading: false, stuck: false })
      );
    });

    // A change saved right away online is not worth a message.
    it("says nothing about a change sent while online", async () => {
      const { result } = await setup();
      hold();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await waitFor(() => expect(result.current.sync.pending).toBe(1));
      expect(result.current.sync).toEqual({ isOnline: true, pending: 1, uploading: false, stuck: false });
    });
  });

  // A server that keeps failing: the change is held (safer than dropping it), the
  // person is told why Finish waits, and whoever runs the app hears of it once.
  describe("a change that keeps failing", () => {
    const serverDown = { message: "<html>503 Service Unavailable</html>", code: "", status: 503 };
    const reporter = jest.fn();

    beforeEach(() => {
      reporter.mockReset();
      setErrorReporter(reporter);
      // The client of the outer setup keeps a timer per cached query; clear it before replacing it.
      client.clear();
      // Tried again at once, so the test does not wait for the backoff.
      client = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retryDelay: 10 } },
      });
      registerWorkoutOffline(client, { gcTime: Infinity });
      client.setQueryData(keyEs, [exercise()]);
    });
    afterEach(() => setErrorReporter(null));

    it("is reported once, after failing five times in a row, without the values typed", async () => {
      expect(STUCK_AFTER_FAILURES).toBe(5);
      updateErrors = Array(7).fill(serverDown);
      const { result } = await setup();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      // The calls first: the pending count may not have seen the change yet.
      await waitFor(() => expect(calls).toHaveLength(8));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(reporter).toHaveBeenCalledTimes(1);
      const [error, context] = reporter.mock.calls[0];
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toBe("A workout change keeps failing");
      expect(error.cause).toBeUndefined();
      expect(context).toEqual({
        source: "sync",
        key: ["workout", "updateSet"],
        failureCount: 5,
        status: 503,
      });
    });

    it("is not reported when it is saved before failing five times", async () => {
      updateErrors = Array(4).fill(serverDown);
      const { result } = await setup();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await waitFor(() => expect(calls).toHaveLength(5));
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(reporter).not.toHaveBeenCalled();
    });

    // Waiting for a session is not the server failing: those tries do not count.
    describe("while signed out", () => {
      const signedOutFor = (times: number) => {
        for (let i = 0; i < times; i++) {
          getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
        }
      };

      it("is not reported when one server failure follows the tries made signed out", async () => {
        signedOutFor(7);
        updateErrors = [serverDown];
        const { result } = await setup();

        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

        await waitFor(() => expect(calls).toHaveLength(2));
        await waitFor(() => expect(result.current.sync.pending).toBe(0));
        expect(getSession).toHaveBeenCalledTimes(9);
        expect(reporter).not.toHaveBeenCalled();
      });

      it("is reported once five server failures follow the tries made signed out", async () => {
        signedOutFor(7);
        updateErrors = Array(5).fill(serverDown);
        const { result } = await setup();

        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

        await waitFor(() => expect(calls).toHaveLength(6));
        await waitFor(() => expect(result.current.sync.pending).toBe(0));
        expect(reporter).toHaveBeenCalledTimes(1);
        expect(reporter.mock.calls[0][1]).toEqual({
          source: "sync",
          key: ["workout", "updateSet"],
          failureCount: 5,
          status: 503,
        });
      });

      // "No cierres sesión" means nothing to someone who is already signed out.
      it("is not shown on screen when the only failures are the tries made signed out", async () => {
        getSession.mockResolvedValue({ data: { session: null }, error: null });
        const { result } = await setup();

        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

        await waitFor(() => expect(getSession.mock.calls.length).toBeGreaterThan(STUCK_AFTER_FAILURES + 1));
        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 100)));
        expect(result.current.sync.pending).toBe(1);
        expect(result.current.sync.stuck).toBe(false);
        getSession.mockResolvedValue(signedIn);
        await waitFor(() => expect(calls).toHaveLength(1));
        await waitFor(() => expect(result.current.sync.pending).toBe(0));
        expect(reporter).not.toHaveBeenCalled();
      });
    });

    it("is neither reported nor shown while it simply waits offline", async () => {
      const { result } = await setup();
      await goOffline();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
      await act(() => new Promise<void>((resolve) => setTimeout(resolve, 200)));

      expect(result.current.sync).toEqual({ isOnline: false, pending: 1, uploading: false, stuck: false });
      expect(reporter).not.toHaveBeenCalled();
    });

    it("is shown on screen while it keeps failing, and no longer once it is saved", async () => {
      updateErrors = Array(1000).fill(serverDown);
      const { result } = await setup();

      await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

      await waitFor(() => expect(result.current.sync.stuck).toBe(true));
      expect(result.current.sync.uploading).toBe(true);
      updateErrors = [];
      await waitFor(() => expect(result.current.sync.pending).toBe(0));
      expect(result.current.sync.stuck).toBe(false);
      expect(reporter).toHaveBeenCalledTimes(1);
    });

    // A change dropped with its discarded workout stops on purpose; any other error is reported.
    it("does not report a change dropped with its discarded workout", () => {
      reportError(new DiscardedWorkoutError(), { source: "mutation" });
      expect(reporter).not.toHaveBeenCalled();

      reportError(new Error("x"), { source: "mutation" });
      expect(reporter).toHaveBeenCalledTimes(1);
    });

    describe("discarding while a change is tried again", () => {
      const networkDown = { code: "", message: "TypeError: Network request failed" };
      const updatesOf = (setId: string) =>
        calls.filter(([kind, , id]) => kind === "update" && id === setId);

      it("keeps the change when the discard is refused, and then saves it", async () => {
        updateErrors = Array(3).fill(networkDown);
        deleteErrors = [{ code: "42501", message: "permission denied for table workouts" }];
        const { result } = await setup();
        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
        await waitFor(() => expect(updatesOf("s1").length).toBeGreaterThan(0));

        await act(() =>
          expect(result.current.discard.mutateAsync("w1")).rejects.toMatchObject({ code: "42501" })
        );

        await waitFor(() => expect(updatesOf("s1")).toHaveLength(4));
        await waitFor(() => expect(result.current.sync.pending).toBe(0));
        expect(sets()[0].reps).toBe(9);
      });

      it("keeps the changes when the discard deleted nothing, and sends a later one", async () => {
        deleteFindsRow = false;
        const { result } = await setup();

        await act(() =>
          expect(result.current.discard.mutateAsync("w1")).rejects.toThrow("Workout w1 was not deleted")
        );
        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));

        await waitFor(() => expect(updatesOf("s1")).toHaveLength(1));
        await waitFor(() => expect(result.current.sync.pending).toBe(0));
      });

      it("stops the change of the discarded workout only, on that client only", async () => {
        updateErrors = [networkDown];
        const { result } = await setup();
        const release = hold();
        await act(async () => result.current.update.mutate({ setId: "s1", patch: { reps: 9 } }));
        await act(async () => result.current.discard.mutate("w1"));

        await act(async () => release());
        await waitFor(() => expect(calls).toContainEqual(["delete", "workouts", "w1"]));
        await act(() => new Promise<void>((resolve) => setTimeout(resolve, 200)));

        expect(updatesOf("s1")).toHaveLength(1);
        expect(reporter).not.toHaveBeenCalled();

        // Another workout on the same client.
        client.setQueryData(["workoutExercises", "w2", "es"], [exercise()]);
        const other = await renderHook(() => useUpdateWorkoutSet("w2"), { wrapper });
        await act(async () => other.result.current.mutate({ setId: "x1", patch: { reps: 5 } }));
        await waitFor(() => expect(updatesOf("x1")).toHaveLength(1));

        // The same workout on another client (another account's session, a test).
        const fresh = new QueryClient({
          defaultOptions: { queries: { retry: false }, mutations: { retryDelay: 10 } },
        });
        registerWorkoutOffline(fresh, { gcTime: Infinity });
        fresh.setQueryData(keyEs, [exercise()]);
        const again = await renderHook(() => useUpdateWorkoutSet("w1"), {
          wrapper: ({ children }: { children: ReactNode }) => (
            <QueryClientProvider client={fresh}>{children}</QueryClientProvider>
          ),
        });
        await act(async () => again.result.current.mutate({ setId: "s1", patch: { reps: 7 } }));
        await waitFor(() => expect(calls).toContainEqual(["update", "workout_sets", "s1", { reps: 7 }]));
        await act(async () => fresh.clear());
      });
    });
  });
});
