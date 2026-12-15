import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { useExerciseMuscles } from "..";
import { getExerciseMuscles } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn() } }));

const from = supabase.from as unknown as jest.Mock;
const select = jest.fn();
const inFilter = jest.fn();

const SELECT = "gymbro_exercise_id, target, secondary";

// What PostgREST answers for rows of the view exercise_muscles.
const bench = {
  gymbro_exercise_id: "bench",
  target: "pectorals",
  secondary: [
    { muscle: "shoulders", weight: 0.5 },
    { muscle: "triceps", weight: 0.5 },
  ],
};
// A corrected leg press: a minor secondary weighs 0.25.
const legPress = {
  gymbro_exercise_id: "legPress",
  target: "quads",
  secondary: [
    { muscle: "glutes", weight: 0.5 },
    { muscle: "hamstrings", weight: 0.25 },
  ],
};
const plank = { gymbro_exercise_id: "plank", target: null, secondary: null };

beforeEach(() => {
  from.mockReset().mockReturnValue({ select });
  select.mockReset().mockReturnValue({ in: inFilter });
  inFilter.mockReset();
});

describe("getExerciseMuscles", () => {
  it("reads the primary muscle and the weighted secondary ones of the exercises from the view", async () => {
    inFilter.mockResolvedValue({ data: [bench, legPress, plank], error: null });

    await expect(getExerciseMuscles(["bench", "legPress", "plank"])).resolves.toEqual({
      bench: { target: "pectorals", secondary: bench.secondary },
      legPress: { target: "quads", secondary: legPress.secondary },
      plank: { target: null, secondary: [] },
    });
    expect(from).toHaveBeenCalledWith("exercise_muscles");
    expect(select).toHaveBeenCalledWith(SELECT);
    expect(inFilter).toHaveBeenCalledWith("gymbro_exercise_id", ["bench", "legPress", "plank"]);
  });

  it("reads an exercise that doesn't count (a no-target correction) as no target and no secondaries", async () => {
    inFilter.mockResolvedValue({ data: [{ gymbro_exercise_id: "stretch", target: null, secondary: [] }], error: null });

    await expect(getExerciseMuscles(["stretch"])).resolves.toEqual({ stretch: { target: null, secondary: [] } });
  });

  it("leaves out a secondary without a muscle name or a weight", async () => {
    inFilter.mockResolvedValue({
      data: [
        {
          gymbro_exercise_id: "odd",
          target: "lats",
          secondary: [{ muscle: "biceps", weight: 0.5 }, { muscle: null, weight: 0.5 }, { muscle: "forearms" }, "traps"],
        },
      ],
      error: null,
    });

    await expect(getExerciseMuscles(["odd"])).resolves.toEqual({
      odd: { target: "lats", secondary: [{ muscle: "biceps", weight: 0.5 }] },
    });
  });

  it("asks for nothing when there are no exercises", async () => {
    await expect(getExerciseMuscles([])).resolves.toEqual({});
    expect(from).not.toHaveBeenCalled();
  });

  it("asks in groups of 100 ids, so the address stays short", async () => {
    const ids = Array.from({ length: 150 }, (_, index) => `e-${index}`);
    inFilter.mockResolvedValue({ data: [], error: null });

    await getExerciseMuscles(ids);

    expect(inFilter).toHaveBeenCalledTimes(2);
    expect(inFilter).toHaveBeenNthCalledWith(1, "gymbro_exercise_id", ids.slice(0, 100));
    expect(inFilter).toHaveBeenNthCalledWith(2, "gymbro_exercise_id", ids.slice(100));
  });

  it("throws the error the database answers", async () => {
    inFilter.mockResolvedValue({ data: null, error: new Error("boom") });

    await expect(getExerciseMuscles(["bench"])).rejects.toThrow("boom");
  });
});

describe("useExerciseMuscles", () => {
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => client.clear());

  it("loads the muscles of the exercises it is given", async () => {
    inFilter.mockResolvedValue({ data: [bench], error: null });

    const { result } = await renderHook(() => useExerciseMuscles(["bench"]), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toEqual({ bench: { target: "pectorals", secondary: bench.secondary } });
  });

  it("does not ask while there are no exercises", async () => {
    const { result } = await renderHook(() => useExerciseMuscles([]), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(from).not.toHaveBeenCalled();
  });
});
