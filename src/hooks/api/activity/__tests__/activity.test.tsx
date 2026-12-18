import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { supabase } from "@/lib/supabase";
import { useActivity, useMarkActivityRead, useUnreadActivityCount } from "..";
import {
  countUnreadActivity,
  getActivity,
  markActivityRead,
  publishSplitUpdate,
} from "../queries";

jest.mock("@/lib/supabase", () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: "me" } } }),
}));

const rpc = supabase.rpc as unknown as jest.Mock;
const from = supabase.from as unknown as jest.Mock;

/** Stands in for `from("activity_items").select(..., { count, head }).is("read_at", null)`. */
const stubCount = (result: { count: number | null; error: unknown }) => {
  const is = jest.fn().mockResolvedValue(result);
  const select = jest.fn(() => ({ is }));
  from.mockReturnValue({ select });
  return { select, is };
};

const item = {
  id: "a1",
  kind: "split_updated",
  actor_id: "u-juan",
  actor_user_name: "juan",
  actor_first_name: null,
  actor_last_name: null,
  actor_avatar_url: null,
  split_id: "s1",
  split_name: "PPL",
  routine_ids: ["r1"],
  routine_names: ["Push"],
  created_at: "2026-12-22T10:00:00Z",
  read_at: null,
};

let queryClient: QueryClient;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  rpc.mockReset();
  from.mockReset();
});

afterEach(() => queryClient.clear());

describe("activity queries", () => {
  // S7: closing an editing session calls the RPC and learns how many gymbros were told.
  it("publishes the split update with the routines that changed", async () => {
    rpc.mockResolvedValue({ data: 2, error: null });
    await expect(publishSplitUpdate("s1", ["r1", "r2"])).resolves.toBe(2);
    expect(rpc).toHaveBeenCalledWith("publish_split_update", {
      p_split_id: "s1",
      p_routine_ids: ["r1", "r2"],
    });
  });

  it("reads the inbox and marks items read", async () => {
    rpc.mockResolvedValueOnce({ data: [item], error: null });
    await expect(getActivity()).resolves.toEqual([item]);
    expect(rpc).toHaveBeenCalledWith("get_activity", { p_limit: 50 });

    rpc.mockResolvedValueOnce({ data: null, error: null });
    await expect(getActivity()).resolves.toEqual([]);

    rpc.mockResolvedValueOnce({ data: 1, error: null });
    await expect(markActivityRead(["a1"])).resolves.toBe(1);
    expect(rpc).toHaveBeenCalledWith("mark_activity_read", { p_ids: ["a1"] });
  });

  // The generated type says these are never null; an unread row has read_at null
  // and an author without a name or avatar has nulls too.
  it("keeps an unread row unread and the author's missing data null", async () => {
    const unread = {
      ...item,
      actor_user_name: null,
      actor_first_name: null,
      actor_last_name: null,
      actor_avatar_url: null,
      read_at: null,
    };
    const read = { ...item, id: "a0", actor_first_name: "Juan", read_at: "2026-12-22T11:00:00Z" };
    rpc.mockResolvedValueOnce({ data: [unread, read], error: null });

    const items = await getActivity();

    expect(items).toEqual([unread, read]);
    expect(items[0].read_at).toBeNull();
    expect(items[0].actor_user_name).toBeNull();
    expect(items[0].actor_avatar_url).toBeNull();
    expect(items[1].read_at).toBe("2026-12-22T11:00:00Z");
  });

  // S4: the bell counts the unread items (RLS keeps only the user's own).
  // The database leaves out the items the user can no longer see (S3).
  it("counts the unread items", async () => {
    const { select, is } = stubCount({ count: 3, error: null });
    await expect(countUnreadActivity()).resolves.toBe(3);
    expect(from).toHaveBeenCalledWith("activity_items");
    expect(select).toHaveBeenCalledWith("id", { count: "exact", head: true });
    expect(is).toHaveBeenCalledWith("read_at", null);

    stubCount({ count: null, error: null });
    await expect(countUnreadActivity()).resolves.toBe(0);
  });

  it("throws the database errors", async () => {
    const error = new Error("boom");
    rpc.mockResolvedValue({ data: null, error });
    await expect(publishSplitUpdate("s1", [])).rejects.toBe(error);
    await expect(getActivity()).rejects.toBe(error);
    await expect(markActivityRead(["a1"])).rejects.toBe(error);
    stubCount({ count: null, error });
    await expect(countUnreadActivity()).rejects.toBe(error);
  });
});

describe("activity hooks", () => {
  // S4, S7: polled like the gymbro requests, every 60 s.
  it("polls the unread count every minute", async () => {
    stubCount({ count: 2, error: null });
    const { result } = await renderHook(() => useUnreadActivityCount(), { wrapper });

    await waitFor(() => expect(result.current.data).toBe(2));
    const query = queryClient.getQueryCache().find({ queryKey: ["activity", "unread", "me"] });
    expect((query?.options as { refetchInterval?: number }).refetchInterval).toBe(60_000);
  });

  it("lists the inbox", async () => {
    rpc.mockResolvedValue({ data: [item], error: null });
    const { result } = await renderHook(() => useActivity(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual([item]));
  });

  // S7: opening the inbox marks the items read, and the bell follows.
  it("marking read refreshes the unread count", async () => {
    rpc.mockResolvedValue({ data: 1, error: null });
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useMarkActivityRead(), { wrapper });

    await act(() => result.current.mutateAsync(["a1"]));

    expect(rpc).toHaveBeenCalledWith("mark_activity_read", { p_ids: ["a1"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["activity", "unread"] });
  });
});
