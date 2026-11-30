import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { makeProgressSession } from "@/test-utils/factories";
import { useProgressSessions } from "..";

jest.mock("@/lib/supabase", () => ({ supabase: { rpc: jest.fn() } }));

const rpc = supabase.rpc as unknown as jest.Mock;

describe("useProgressSessions", () => {
  // A cache keeps a timer per query (its gcTime); clearing it lets Jest exit.
  let client: QueryClient;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );

  beforeEach(() => {
    rpc.mockReset();
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  afterEach(() => client.clear());

  it("loads the sessions in the language it is given", async () => {
    const sessions = [makeProgressSession()];
    rpc.mockResolvedValue({ data: sessions, error: null });

    const { result } = await renderHook(() => useProgressSessions("en"), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(result.current.data).toEqual(sessions);
    expect(rpc).toHaveBeenCalledWith("get_progress_sessions", { p_language: "en" });
  });

  // Exercise names arrive translated, so switching language must not reuse the other language's.
  it("loads again when the language changes", async () => {
    rpc.mockResolvedValue({ data: [], error: null });

    const { result, rerender } = await renderHook(
      ({ language }: { language: "es" | "en" }) => useProgressSessions(language),
      { wrapper, initialProps: { language: "es" } }
    );
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await rerender({ language: "en" });
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));

    expect(rpc).toHaveBeenLastCalledWith("get_progress_sessions", { p_language: "en" });
  });
});
