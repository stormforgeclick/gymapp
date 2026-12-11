import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useImportRoutine, useImportSplit, useOwnCopy } from "..";
import { getOwnCopy, importRoutine, importSplit } from "../queries";

jest.mock("../queries", () => ({
  getOwnCopy: jest.fn(),
  importRoutine: jest.fn(),
  importSplit: jest.fn(),
}));
jest.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: "me" } } }),
}));

let queryClient: QueryClient;

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

beforeEach(() => {
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  (getOwnCopy as jest.Mock).mockReset();
  (importRoutine as jest.Mock).mockReset();
  (importSplit as jest.Mock).mockReset();
});

afterEach(() => queryClient.clear());

describe("useOwnCopy", () => {
  it("asks for the signed-in user's copy of the routine", async () => {
    (getOwnCopy as jest.Mock).mockResolvedValue("copy-1");

    const { result } = await renderHook(() => useOwnCopy("r1"), { wrapper });

    await waitFor(() => expect(result.current.data).toBe("copy-1"));
    expect(getOwnCopy).toHaveBeenCalledWith("r1", "me");
  });

  // The screen's own state is gone once it is left; the copy must come back
  // from the database when it is opened again.
  it("knows about a copy saved from the screen, so reopening it still says so", async () => {
    (getOwnCopy as jest.Mock).mockResolvedValue(null);
    (importRoutine as jest.Mock).mockResolvedValue("copy-2");
    const { result } = await renderHook(
      () => ({ copy: useOwnCopy("r1"), save: useImportRoutine() }),
      { wrapper }
    );
    await waitFor(() => expect(result.current.copy.isSuccess).toBe(true));
    expect(result.current.copy.data).toBeNull();

    (getOwnCopy as jest.Mock).mockResolvedValue("copy-2");
    await act(() => result.current.save.mutateAsync("r1"));

    await waitFor(() => expect(result.current.copy.data).toBe("copy-2"));
  });
});

describe("useImportSplit", () => {
  it("copies the split and refreshes the user's splits and routines", async () => {
    (importSplit as jest.Mock).mockResolvedValue("new-split");
    const invalidate = jest.spyOn(queryClient, "invalidateQueries");
    const { result } = await renderHook(() => useImportSplit(), { wrapper });

    await act(() => result.current.mutateAsync({ splitId: "s1", name: "PPL" }));

    expect(importSplit).toHaveBeenCalledWith("s1", "PPL");
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["splits"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["routines"] });
  });
});
