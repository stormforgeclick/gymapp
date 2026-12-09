import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { makeSet, makeWorkoutExercise } from "@/test-utils/factories";
import { useDeleteWorkoutSet } from "..";
import type { WorkoutExercise } from "../queries";

// Changes to a workout are sent only with a session.
jest.mock("@/lib/supabase", () => ({
  supabase: {
    from: jest.fn(),
    auth: { getSession: () => Promise.resolve({ data: { session: {} }, error: null }) },
  },
}));

const from = supabase.from as unknown as jest.Mock;

/** Stands in for `from("workout_sets").delete().eq("id", ...)`. */
const stubDelete = (error: Error | null = null) => {
  const eq = jest.fn(() => Promise.resolve({ error }));
  from.mockReturnValue({ delete: () => ({ eq }) });
  return eq;
};

const key = ["workoutExercises", "w1", "es"];

const exercise = () =>
  makeWorkoutExercise({
    id: "we-1",
    sets: [
      makeSet({ id: "s1", position: 1, target_min_reps: 8, target_max_reps: 12 }),
      makeSet({ id: "s2", position: 2, target_min_reps: 6, target_max_reps: 8 }),
      makeSet({ id: "s3", position: 3, target_min_reps: 10, target_max_reps: 10 }),
    ],
  });

describe("useDeleteWorkoutSet", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const cached = () => client.getQueryData<WorkoutExercise[]>(key)?.[0].sets ?? [];

  const setup = () => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(key, [exercise()]);
    return renderHook(() => useDeleteWorkoutSet("w1"), { wrapper });
  };

  beforeEach(() => from.mockReset());
  afterEach(() => client.clear());

  // Positions are not renumbered: the plan is looked up by position.
  it("removes a middle set and leaves the others with their positions and plans", async () => {
    const eq = stubDelete();
    const { result } = await setup();

    await act(() => result.current.mutateAsync("s2"));

    expect(eq).toHaveBeenCalledWith("id", "s2");
    expect(cached()).toEqual([exercise().sets[0], exercise().sets[2]]);
  });

  it("puts the set back when the database refuses", async () => {
    stubDelete(new Error("offline"));
    const { result } = await setup();

    await expect(act(() => result.current.mutateAsync("s2"))).rejects.toThrow("offline");

    expect(cached()).toEqual(exercise().sets);
  });
});
