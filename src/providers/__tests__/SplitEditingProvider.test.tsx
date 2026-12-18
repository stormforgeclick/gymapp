import AsyncStorage from "@react-native-async-storage/async-storage";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { publishSplitUpdate } from "@/hooks/api/activity/queries";
import {
  AUTO_FINISH_AFTER_MS,
  editSessionsKey,
  reportRoutineEdit,
  serializeSessions,
  type EditSession,
} from "@/lib/splitEditing";
import { SplitEditingProvider, useSplitEditing } from "../SplitEditingProvider";

jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@/hooks/api/activity/queries", () => ({ publishSplitUpdate: jest.fn() }));
let mockUserId = "me";
jest.mock("@/providers/AuthProvider", () => ({
  useAuth: () => ({ session: { user: { id: mockUserId } } }),
}));
const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));

const publish = publishSplitUpdate as jest.Mock;
const KEY = editSessionsKey("me");
const T0 = 1_800_000_000_000;

let now = T0;
let queryClient: QueryClient;
let appStateListeners: ((state: AppStateStatus) => void)[];

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>
    <SplitEditingProvider>{children}</SplitEditingProvider>
  </QueryClientProvider>
);

const stored = async () => JSON.parse((await AsyncStorage.getItem(KEY)) ?? "{}");

const session = (overrides: Partial<EditSession> = {}): EditSession => ({
  splitId: "s1",
  routineIds: ["r1"],
  startedAt: T0,
  lastChangeAt: T0,
  finishRequested: false,
  ...overrides,
});

const setup = async () => {
  const hook = await renderHook(() => useSplitEditing(), { wrapper });
  // Reading the phone's copy is async.
  await act(async () => {});
  return hook;
};

beforeEach(async () => {
  mockUserId = "me";
  now = T0;
  jest.spyOn(Date, "now").mockImplementation(() => now);
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    appStateListeners.push(listener as (state: AppStateStatus) => void);
    return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
  });
  await AsyncStorage.clear();
  publish.mockReset();
  mockToast.mockReset();
  onlineManager.setOnline(true);
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClient.setQueryData(["routines", "es"], [
    { id: "r1", name: "Push", color: "#fff", quantity: 1, tags: [], split_id: "s1" },
    { id: "r2", name: "Pull", color: "#fff", quantity: 1, tags: [], split_id: "s1" },
  ]);
  queryClient.setQueryData(["routineExercises", "r2", "es"], [{ id: "re-9" }]);
  queryClient.setQueryData(["splits"], [
    { id: "s1", name: "PPL", privacy: "gymbros", is_active: true, routines: 2, created_at: "" },
    { id: "s2", name: "Solo", privacy: "private", is_active: false, routines: 0, created_at: "" },
  ]);
});

afterEach(() => {
  jest.restoreAllMocks();
  queryClient.clear();
});

// S2, S7: the session starts with the first saved change and is kept on the phone.
describe("starting a session", () => {
  it("opens one at the first change and records the routines that changed", async () => {
    await setup();
    expect(await AsyncStorage.getItem(KEY)).toBeNull();

    await act(async () => reportRoutineEdit({ routineId: "r1" }));
    now = T0 + 1000;
    // Removing an exercise names only the exercise: its routine comes from the cache.
    await act(async () => reportRoutineEdit({ routineExerciseId: "re-9" }));

    expect(await stored()).toEqual({
      s1: session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 1000 }),
    });
  });

  it("a new routine opens it for the split it went to", async () => {
    await setup();
    await act(async () => reportRoutineEdit({ splitId: "s2", routineId: "r7" }));
    expect(await stored()).toEqual({ s2: session({ splitId: "s2", routineIds: ["r7"] }) });
  });

  it("ignores a change it can't place in a split", async () => {
    await setup();
    await act(async () => reportRoutineEdit({ routineId: "unknown" }));
    await act(async () => reportRoutineEdit({ routineExerciseId: "unknown" }));
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("survives a restart", async () => {
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    await setup();
    expect(await stored()).toEqual({ s1: session() });
    expect(publish).not.toHaveBeenCalled();
  });
});

// S2 (L10): there is no Finalizar; sessions only finish on their own, quietly.
describe("no manual finish", () => {
  it("offers only finishing the idle sessions, and never toasts", async () => {
    publish.mockResolvedValue(2);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    const { result } = await setup();

    expect(Object.keys(result.current)).toEqual(["finishIdle"]);
    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
    expect(mockToast).not.toHaveBeenCalled();
  });
});

// S2, S7: after 30 minutes without changes it finishes on its own.
describe("auto-finish", () => {
  it("finishes an idle session when the app opens, without a toast", async () => {
    publish.mockResolvedValue(2);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    await setup();

    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
    await waitFor(async () => expect(await stored()).toEqual({}));
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("finishes it when the app becomes active, only once it is idle", async () => {
    publish.mockResolvedValue(2);
    await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    now = T0 + AUTO_FINISH_AFTER_MS - 1;
    await act(async () => appStateListeners.forEach((listener) => listener("active")));
    expect(publish).not.toHaveBeenCalled();

    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => appStateListeners.forEach((listener) => listener("background")));
    expect(publish).not.toHaveBeenCalled();
    await act(async () => appStateListeners.forEach((listener) => listener("active")));
    expect(publish).toHaveBeenCalledWith("s1", ["r1"]);
    await waitFor(async () => expect(await stored()).toEqual({}));
  });

  it("finishes idle sessions when asked (the routines screen is focused)", async () => {
    publish.mockResolvedValue(2);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    now = T0 + AUTO_FINISH_AFTER_MS - 1;
    await act(async () => result.current.finishIdle());
    expect(publish).not.toHaveBeenCalled();

    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => result.current.finishIdle());
    expect(publish).toHaveBeenCalledWith("s1", ["r1"]);
    await waitFor(async () => expect(await stored()).toEqual({}));
  });

  it("does not publish twice while on its way, and keeps a change saved meanwhile", async () => {
    let resolve: (told: number) => void = () => {};
    publish.mockReturnValue(new Promise<number>((r) => (resolve = r)));
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => result.current.finishIdle());
    await act(async () => result.current.finishIdle());
    expect(publish).toHaveBeenCalledTimes(1);

    now = T0 + AUTO_FINISH_AFTER_MS + 5;
    await act(async () => reportRoutineEdit({ routineId: "r2" }));
    await act(async () => resolve(1));

    expect(await stored()).toEqual({
      s1: session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + AUTO_FINISH_AFTER_MS + 5 }),
    });
  });

  it("an idle session that fails on the way stays open, quietly", async () => {
    publish.mockRejectedValue(new TypeError("Network request failed"));
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    await setup();

    await waitFor(() => expect(publish).toHaveBeenCalled());
    await act(async () => {});
    expect(await stored()).toEqual({ s1: session() });
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("a refusal (the split is gone) closes the session, quietly", async () => {
    publish.mockRejectedValue(
      Object.assign(new Error("split not found"), { code: "P0001", status: 400 })
    );
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    await setup();

    await waitFor(async () => expect(await stored()).toEqual({}));
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("a session saved while Finalizar existed, waiting to be told, goes at the next chance", async () => {
    publish.mockResolvedValue(1);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session({ finishRequested: true }) }));

    await setup();

    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
    await waitFor(async () => expect(await stored()).toEqual({}));
  });
});

// S7: offline the session waits and finishes when back online.
describe("offline", () => {
  it("an idle session waits offline and finishes when back online, quietly", async () => {
    publish.mockResolvedValue(1);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;
    onlineManager.setOnline(false);
    const { result } = await setup();
    await act(async () => result.current.finishIdle());
    await act(async () => appStateListeners.forEach((listener) => listener("active")));
    expect(publish).not.toHaveBeenCalled();
    expect(await stored()).toEqual({ s1: session() });

    await act(async () => onlineManager.setOnline(true));

    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
    await waitFor(async () => expect(await stored()).toEqual({}));
    expect(mockToast).not.toHaveBeenCalled();
  });
});

// S7: kept on the phone per user; another user's sessions are never theirs.
describe("switching users", () => {
  it("keeps each user's sessions apart, restored from the phone", async () => {
    publish.mockResolvedValue(1);
    mockUserId = "A";
    const { result, rerender } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    mockUserId = "B";
    await rerender({});
    await act(async () => {});
    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => result.current.finishIdle());
    expect(publish).not.toHaveBeenCalled();
    expect(await AsyncStorage.getItem("gymbro.splitEditing.B")).toBeNull();

    mockUserId = "A";
    await rerender({});
    await act(async () => {});
    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
  });
});

describe("without the provider", () => {
  it("does nothing", async () => {
    const { result } = await renderHook(() => useSplitEditing());
    expect(Object.keys(result.current)).toEqual(["finishIdle"]);
    expect(() => result.current.finishIdle()).not.toThrow();
  });
});
