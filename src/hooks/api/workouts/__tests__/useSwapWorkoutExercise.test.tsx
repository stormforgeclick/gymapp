import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { useSwapWorkoutExercise } from "..";

// Changes to a workout are sent only with a session.
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: jest.fn(),
    auth: { getSession: () => Promise.resolve({ data: { session: {} }, error: null }) },
  },
}));

const from = supabase.from as unknown as jest.Mock;

/** Stands in for `from("workout_exercises").update(...).eq("id", ...).select("id")`. */
const stubUpdate = (result: { data: unknown; error: unknown }) => {
  const select = jest.fn().mockResolvedValue(result);
  const eq = jest.fn(() => ({ select }));
  const update = jest.fn(() => ({ eq }));
  from.mockReturnValue({ update });
  return { update, eq, select };
};

describe("useSwapWorkoutExercise", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const isStale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;
  const key = ["workoutExercises", "w1", "es"];
  const vars = { workoutExerciseId: "we-1", gymbroExerciseId: "ge-9" };

  const setup = () => renderHook(() => useSwapWorkoutExercise("w1"), { wrapper });

  beforeEach(() => {
    from.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(key, []);
  });
  afterEach(() => client.clear());

  // Only the exercise changes: the row keeps its routine exercise, position and sets.
  it("changes only the exercise of that workout row and asks which row changed", async () => {
    const { update, eq, select } = stubUpdate({ data: [{ id: "we-1" }], error: null });
    const { result } = await setup();

    await act(() => result.current.mutateAsync(vars));

    expect(from).toHaveBeenCalledWith("workout_exercises");
    expect(update).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledWith({ gymbro_exercise_id: "ge-9" });
    expect(eq).toHaveBeenCalledWith("id", "we-1");
    expect(select).toHaveBeenCalledWith("id");
  });

  it("refreshes the workout's exercises once it is swapped", async () => {
    stubUpdate({ data: [{ id: "we-1" }], error: null });
    const { result } = await setup();

    await act(() => result.current.mutateAsync(vars));

    expect(isStale(key)).toBe(true);
  });

  // Row level security hides another person's row: nothing changes and no error comes back.
  it("fails when no row was changed", async () => {
    stubUpdate({ data: [], error: null });
    const { result } = await setup();

    await act(() =>
      expect(result.current.mutateAsync(vars)).rejects.toThrow("Workout exercise we-1 was not swapped")
    );
    expect(isStale(key)).toBe(false);
  });

  it("fails with the database error", async () => {
    const error = new Error("Finished workout exercises cannot be modified");
    stubUpdate({ data: null, error });
    const { result } = await setup();

    await act(() => expect(result.current.mutateAsync(vars)).rejects.toBe(error));
    expect(isStale(key)).toBe(false);
  });
});
