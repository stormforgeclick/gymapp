import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { useAddWorkoutExercise } from "..";

// Changes to a workout are sent only with a session.
jest.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: jest.fn(),
    auth: { getSession: () => Promise.resolve({ data: { session: {} }, error: null }) },
  },
}));
// The row's id is made on the phone, so sending it twice adds it once.
jest.mock("expo-crypto", () => ({ randomUUID: () => "we-new" }));

const rpc = supabase.rpc as unknown as jest.Mock;

describe("useAddWorkoutExercise", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const isStale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  const key = ["workoutExercises", "w1", "es"];

  const setup = () => renderHook(() => useAddWorkoutExercise("w1"), { wrapper });

  beforeEach(() => {
    rpc.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(key, []);
  });
  afterEach(() => client.clear());

  // Only this workout: the routine is not touched.
  it("adds the exercise to the workout through add_workout_exercise and answers its id", async () => {
    rpc.mockResolvedValue({ data: "we-new", error: null });
    const { result } = await setup();

    let id: string | undefined;
    await act(async () => {
      id = await result.current.mutateAsync("ge-9");
    });

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("add_workout_exercise", {
      p_workout_id: "w1",
      p_gymbro_exercise_id: "ge-9",
      p_id: "we-new",
    });
    expect(id).toBe("we-new");
  });

  it("refreshes the workout's exercises once it is added", async () => {
    rpc.mockResolvedValue({ data: "we-new", error: null });
    const { result } = await setup();

    await act(() => result.current.mutateAsync("ge-9"));

    expect(isStale(key)).toBe(true);
  });

  it("fails with the database error and leaves the exercises alone", async () => {
    const error = new Error("workout not found or not active");
    rpc.mockResolvedValue({ data: null, error });
    const { result } = await setup();

    await act(() => expect(result.current.mutateAsync("ge-9")).rejects.toBe(error));

    expect(isStale(key)).toBe(false);
  });

  it("fails when the database answers no id", async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    const { result } = await setup();

    await act(() =>
      expect(result.current.mutateAsync("ge-9")).rejects.toThrow("add_workout_exercise returned no id")
    );
  });
});
