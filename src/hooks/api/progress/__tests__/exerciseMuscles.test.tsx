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

const SELECT =
  "id, exercise_names(name_en), targets(name_en), exercise_secondary_muscles(muscle_groups(name_en))";

// What PostgREST answers for the catalog rows, embedded tables included.
const bench = {
  id: "bench",
  exercise_names: { name_en: "barbell bench press" },
  targets: { name_en: "pectorals" },
  exercise_secondary_muscles: [
    { muscle_groups: { name_en: "shoulders" } },
    { muscle_groups: { name_en: "triceps" } },
  ],
};
const plank = { id: "plank", exercise_names: null, targets: null, exercise_secondary_muscles: [{ muscle_groups: null }] };

beforeEach(() => {
  from.mockReset().mockReturnValue({ select });
  select.mockReset().mockReturnValue({ in: inFilter });
  inFilter.mockReset();
});

describe("getExerciseMuscles", () => {
  it("reads the English name and the primary and secondary muscle names of the exercises it is given", async () => {
    inFilter.mockResolvedValue({ data: [bench, plank], error: null });

    await expect(getExerciseMuscles(["bench", "plank"])).resolves.toEqual({
      bench: { name: "barbell bench press", target: "pectorals", secondary: ["shoulders", "triceps"] },
      plank: { name: null, target: null, secondary: [] },
    });
    expect(from).toHaveBeenCalledWith("gymbro_exercises");
    expect(select).toHaveBeenCalledWith(SELECT);
    expect(inFilter).toHaveBeenCalledWith("id", ["bench", "plank"]);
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
    expect(inFilter).toHaveBeenNthCalledWith(1, "id", ids.slice(0, 100));
    expect(inFilter).toHaveBeenNthCalledWith(2, "id", ids.slice(100));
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

    expect(result.current.data).toEqual({
      bench: { name: "barbell bench press", target: "pectorals", secondary: ["shoulders", "triceps"] },
    });
  });

  it("does not ask while there are no exercises", async () => {
    const { result } = await renderHook(() => useExerciseMuscles([]), { wrapper });

    expect(result.current.fetchStatus).toBe("idle");
    expect(from).not.toHaveBeenCalled();
  });
});
