import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import { useMoveFinishedWorkout } from "..";
import type { WorkoutExercise, WorkoutRow } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
// The days are counted on the phone's calendar, in its time zone.
jest.mock("expo-localization", () => ({ getCalendars: () => [{ timeZone: "Europe/Madrid" }] }));

const rpc = supabase.rpc as unknown as jest.Mock;

/** A moment of the device's own time zone, in November 2026. */
const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).toISOString();

const workoutKey = ["workout", "w1"];
const exercisesKey = ["workoutExercises", "w1", "es"];
const historyKey = ["workoutHistory"];

// Three days back, from the start the screen saw (sent so a repeat is refused).
const move = { days: -3, expectedStartedAt: at(20, 9) };
const row: WorkoutRow = { id: "w1", routine_id: null, started_at: at(20, 9), finished_at: at(20, 10) };
const logged = () => [
  makeWorkoutExercise({
    id: "we-1",
    sets: [
      makeSet({ id: "s1", completed: true, completed_at: at(20, 9, 10) }),
      makeSet({ id: "s2", position: 2, completed: false, completed_at: null }),
    ],
  }),
];

describe("useMoveFinishedWorkout", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const isStale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  const setup = () => renderHook(() => useMoveFinishedWorkout("w1", "es"), { wrapper });

  beforeEach(() => {
    rpc.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(workoutKey, row);
    client.setQueryData(exercisesKey, logged());
    client.setQueryData(["progress", "es"], []);
    client.setQueryData(historyKey, { pages: [[]], pageParams: [null] });
    client.setQueryData(["lastWorkouts"], []);
  });
  afterEach(() => client.clear());

  it("moves the workout through move_finished_workout, with the days, the phone's time zone and the start it saw", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const { result } = await setup();

    await act(() => result.current.mutateAsync(move));

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("move_finished_workout", {
      p_workout_id: "w1",
      p_days: -3,
      p_time_zone: "Europe/Madrid",
      p_expected_started_at: at(20, 9),
    });
  });

  it("shows the workout on its new day at once, with its sets", async () => {
    let answer!: (value: { data: null; error: null }) => void;
    rpc.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result } = await setup();

    await act(async () => {
      result.current.mutate(move);
    });

    await waitFor(() =>
      expect(client.getQueryData<WorkoutRow>(workoutKey)).toMatchObject({
        started_at: at(17, 9),
        finished_at: at(17, 10),
      })
    );
    expect(client.getQueryData<WorkoutExercise[]>(exercisesKey)?.[0].sets.map((set) => set.completed_at)).toEqual([
      at(17, 9, 10),
      null,
    ]);

    await act(async () => answer({ data: null, error: null }));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });

  it("puts the workout back on its day when the move fails", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("refused") });
    const { result } = await setup();

    await expect(act(() => result.current.mutateAsync(move))).rejects.toThrow("refused");

    expect(client.getQueryData<WorkoutRow>(workoutKey)).toEqual(row);
    expect(client.getQueryData(exercisesKey)).toEqual(logged());
  });

  // The day counts in the history, Progress (streak, week, counts) and the exercise chart.
  it("marks the workout, its sets, the history, Progress and the last workouts as stale once it settles", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const { result } = await setup();

    await act(() => result.current.mutateAsync(move));

    expect(isStale(workoutKey)).toBe(true);
    expect(isStale(exercisesKey)).toBe(true);
    expect(isStale(historyKey)).toBe(true);
    expect(isStale(["progress", "es"])).toBe(true);
    expect(isStale(["lastWorkouts"])).toBe(true);
  });
});

describe("useMoveFinishedWorkout when the workout was already moved", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    rpc.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(workoutKey, row);
    client.setQueryData(exercisesKey, logged());
  });
  afterEach(() => client.clear());

  // The first try was saved but its answer was lost: the repeat is refused, and
  // the workout is read again to show where it really is.
  it("puts the cache back and reads the workout and its sets again", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "P0409", message: "workout was already moved" } });
    const { result } = await renderHook(() => useMoveFinishedWorkout("w1", "es"), { wrapper });

    await expect(act(() => result.current.mutateAsync(move))).rejects.toMatchObject({ code: "P0409" });

    expect(client.getQueryData<WorkoutRow>(workoutKey)).toEqual(row);
    await waitFor(() => expect(client.getQueryState(workoutKey)?.isInvalidated).toBe(true));
    expect(client.getQueryState(exercisesKey)?.isInvalidated).toBe(true);
  });
});
