import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useExercises } from "..";
import { getExercises } from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));
jest.mock("../queries", () => ({
  getExercises: jest.fn(),
  getExercise: jest.fn(),
  getExercisesFilters: jest.fn(),
}));

const mockGetExercises = getExercises as jest.Mock;

const page = (name: string) => [{ id: name, name }];

let queryClient: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGetExercises.mockReset();
  // The first search answers at once; any other one stays on its way.
  mockGetExercises.mockImplementation((_filters: unknown, search: string) =>
    search === "" ? Promise.resolve(page("Sentadilla")) : new Promise(() => {})
  );
});

afterEach(() => queryClient.clear());

const searchFor = async (options?: { keepPreviousResults?: boolean }) => {
  const hook = await renderHook(
    ({ search }: { search: string }) => useExercises({}, search, "es", options),
    { wrapper, initialProps: { search: "" } }
  );
  await waitFor(() => expect(hook.result.current.data?.pages).toEqual([page("Sentadilla")]));
  await hook.rerender({ search: "press" });
  return hook;
};

describe("useExercises", () => {
  // S1: in the picker the list must not collapse into skeletons (and jump in height) on each key.
  it("keeps the previous results while the next search loads, when asked to", async () => {
    const { result } = await searchFor({ keepPreviousResults: true });

    expect(result.current.isFetching).toBe(true);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data?.pages).toEqual([page("Sentadilla")]);
  });

  it("drops the previous results while the next search loads, by default", async () => {
    const { result } = await searchFor();

    expect(result.current.isFetching).toBe(true);
    expect(result.current.data).toBeUndefined();
  });
});
