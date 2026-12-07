import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { useFinishWorkout } from "..";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;

describe("useFinishWorkout", () => {
  // A cache keeps a timer per query (its gcTime); clearing it lets Jest exit.
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const isStale = (key: readonly unknown[]) => client.getQueryState(key)?.isInvalidated;

  beforeEach(() => {
    rpc.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => client.clear());

  // A finished workout adds a session to the Progress dashboard: without this it would
  // keep showing the old numbers until the cache expires on its own.
  it("marks the progress data as stale once the workout is finished", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    client.setQueryData(["progress", "es"], []);
    client.setQueryData(["progress", "en"], []);
    const { result } = await renderHook(() => useFinishWorkout(), { wrapper });

    await act(() => result.current.mutateAsync("w1"));

    expect(rpc).toHaveBeenCalledWith("finish_workout", { p_workout_id: "w1" });
    expect(isStale(["progress", "es"])).toBe(true);
    expect(isStale(["progress", "en"])).toBe(true);
  });

  it("leaves the progress data alone when the workout could not be finished", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("boom") });
    client.setQueryData(["progress", "es"], []);
    const { result } = await renderHook(() => useFinishWorkout(), { wrapper });

    await act(() => result.current.mutateAsync("w1").catch(() => undefined));

    expect(isStale(["progress", "es"])).toBe(false);
  });

  // The workout just finished is the newest entry of the history.
  it("marks the workout history as stale once the workout is finished", async () => {
    rpc.mockResolvedValue({ data: {}, error: null });
    client.setQueryData(["workoutHistory"], { pages: [], pageParams: [] });
    const { result } = await renderHook(() => useFinishWorkout(), { wrapper });

    await act(() => result.current.mutateAsync("w1"));

    expect(isStale(["workoutHistory"])).toBe(true);
  });

  it("leaves the workout history alone when the workout could not be finished", async () => {
    rpc.mockResolvedValue({ data: null, error: new Error("boom") });
    client.setQueryData(["workoutHistory"], { pages: [], pageParams: [] });
    const { result } = await renderHook(() => useFinishWorkout(), { wrapper });

    await act(() => result.current.mutateAsync("w1").catch(() => undefined));

    expect(isStale(["workoutHistory"])).toBe(false);
  });
});
