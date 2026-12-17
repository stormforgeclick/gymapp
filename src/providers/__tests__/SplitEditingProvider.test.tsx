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
    const { result } = await setup();
    expect(result.current.sessions).toEqual([]);

    await act(async () => reportRoutineEdit({ routineId: "r1" }));
    now = T0 + 1000;
    // Removing an exercise names only the exercise: its routine comes from the cache.
    await act(async () => reportRoutineEdit({ routineExerciseId: "re-9" }));

    expect(result.current.sessions).toEqual([
      session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 1000 }),
    ]);
    expect(await stored()).toEqual({ s1: session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 1000 }) });
  });

  it("a new routine opens it for the split it went to", async () => {
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ splitId: "s2", routineId: "r7" }));
    expect(result.current.sessions).toEqual([session({ splitId: "s2", routineIds: ["r7"] })]);
  });

  it("ignores a change it can't place in a split", async () => {
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "unknown" }));
    await act(async () => reportRoutineEdit({ routineExerciseId: "unknown" }));
    expect(result.current.sessions).toEqual([]);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it("survives a restart", async () => {
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    const { result } = await setup();
    expect(result.current.sessions).toEqual([session()]);
    expect(publish).not.toHaveBeenCalled();
  });
});

// S7: Finalizar tells the gymbros and says how it went.
describe("Finalizar", () => {
  it("publishes the routines that changed, closes the session and says how many were told", async () => {
    publish.mockResolvedValue(2);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(() => result.current.finish("s1"));

    expect(publish).toHaveBeenCalledWith("s1", ["r1"]);
    expect(mockToast).toHaveBeenCalledWith("Avisamos a 2 gymbros de los cambios en PPL");
    expect(result.current.sessions).toEqual([]);
    expect(await stored()).toEqual({});
  });

  it("says when the split is private and nobody was told", async () => {
    publish.mockResolvedValue(0);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ splitId: "s2" }));

    await act(() => result.current.finish("s2"));

    expect(mockToast).toHaveBeenCalledWith("Tu split es privado: no se avisó a nadie");
  });

  it("says when no gymbro can see it", async () => {
    publish.mockResolvedValue(0);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(() => result.current.finish("s1"));

    expect(mockToast).toHaveBeenCalledWith("Ninguno de tus gymbros puede ver PPL: no se avisó a nadie");
  });

  it("is busy while publishing and keeps a change saved meanwhile", async () => {
    let resolve: (told: number) => void = () => {};
    publish.mockReturnValue(new Promise<number>((r) => (resolve = r)));
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    let finishing: Promise<void> = Promise.resolve();
    await act(async () => {
      finishing = result.current.finish("s1");
    });
    expect(result.current.isFinishing("s1")).toBe(true);
    // A second press while it is on its way does not publish twice.
    await act(() => result.current.finish("s1"));
    expect(publish).toHaveBeenCalledTimes(1);

    now = T0 + 5;
    await act(async () => reportRoutineEdit({ routineId: "r2" }));
    await act(async () => {
      resolve(1);
      await finishing;
    });

    expect(result.current.isFinishing("s1")).toBe(false);
    expect(result.current.sessions).toEqual([
      session({ routineIds: ["r1", "r2"], lastChangeAt: T0 + 5 }),
    ]);
  });

  it("does nothing for a split without a session", async () => {
    const { result } = await setup();
    await act(() => result.current.finish("s1"));
    expect(publish).not.toHaveBeenCalled();
  });

  it("a refusal (the split is gone) closes the session and says it could not tell", async () => {
    publish.mockRejectedValue(Object.assign(new Error("split not found"), { code: "P0001", status: 400 }));
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(() => result.current.finish("s1"));

    expect(mockToast).toHaveBeenCalledWith("No pudimos avisar a tus gymbros.", { tone: "error" });
    expect(result.current.sessions).toEqual([]);
  });
});

// S7: offline the session stays open and finishes when back online.
describe("offline", () => {
  it("keeps it open and tells the gymbros once back online", async () => {
    publish.mockResolvedValue(1);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(async () => onlineManager.setOnline(false));
    await act(() => result.current.finish("s1"));

    expect(publish).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith(
      "Sin conexión: avisaremos a tus gymbros cuando vuelvas a tener conexión"
    );
    expect(result.current.sessions).toEqual([session({ finishRequested: true })]);
    expect((await stored()).s1.finishRequested).toBe(true);

    await act(async () => onlineManager.setOnline(true));
    await waitFor(() => expect(publish).toHaveBeenCalledWith("s1", ["r1"]));
    await waitFor(() => expect(result.current.sessions).toEqual([]));
    expect(mockToast).toHaveBeenLastCalledWith("Avisamos a 1 gymbro de los cambios en PPL");
  });

  it("a request lost on the way stays to finish later", async () => {
    publish.mockRejectedValueOnce(new TypeError("Network request failed"));
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(() => result.current.finish("s1"));

    expect(result.current.sessions).toEqual([session({ finishRequested: true })]);
    expect(mockToast).toHaveBeenCalledWith(
      "Sin conexión: avisaremos a tus gymbros cuando vuelvas a tener conexión"
    );
  });

  it("an idle session waits offline and finishes when back online, quietly", async () => {
    publish.mockResolvedValue(1);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;
    onlineManager.setOnline(false);
    const { result } = await setup();
    expect(publish).not.toHaveBeenCalled();

    await act(async () => onlineManager.setOnline(true));

    await waitFor(() => expect(result.current.sessions).toEqual([]));
    expect(mockToast).not.toHaveBeenCalled();
  });
});

// S2, S7: after 30 minutes without changes it finishes on its own.
describe("auto-finish", () => {
  it("finishes an idle session when the app opens, without a toast", async () => {
    publish.mockResolvedValue(2);
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    const { result } = await setup();

    await waitFor(() => expect(result.current.sessions).toEqual([]));
    expect(publish).toHaveBeenCalledWith("s1", ["r1"]);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("finishes it when the app becomes active, only once it is idle", async () => {
    publish.mockResolvedValue(2);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    now = T0 + AUTO_FINISH_AFTER_MS - 1;
    await act(async () => appStateListeners.forEach((listener) => listener("active")));
    expect(publish).not.toHaveBeenCalled();

    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => appStateListeners.forEach((listener) => listener("background")));
    expect(publish).not.toHaveBeenCalled();
    await act(async () => appStateListeners.forEach((listener) => listener("active")));
    await waitFor(() => expect(result.current.sessions).toEqual([]));
  });

  it("finishes idle sessions when asked (the routines screen is focused)", async () => {
    publish.mockResolvedValue(2);
    const { result } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));

    await act(async () => result.current.finishIdle());
    expect(publish).not.toHaveBeenCalled();

    now = T0 + AUTO_FINISH_AFTER_MS;
    await act(async () => result.current.finishIdle());
    await waitFor(() => expect(result.current.sessions).toEqual([]));
  });

  it("an idle session that fails quietly stays open", async () => {
    publish.mockRejectedValue(new TypeError("Network request failed"));
    await AsyncStorage.setItem(KEY, serializeSessions({ s1: session() }));
    now = T0 + AUTO_FINISH_AFTER_MS;

    const { result } = await setup();

    await waitFor(() => expect(publish).toHaveBeenCalled());
    expect(result.current.sessions).toEqual([session()]);
    expect(mockToast).not.toHaveBeenCalled();
  });
});

// S7: kept on the phone per user; another user's sessions never show.
describe("switching users", () => {
  it("shows each user only their own sessions, restored from the phone", async () => {
    mockUserId = "A";
    const { result, rerender } = await setup();
    await act(async () => reportRoutineEdit({ routineId: "r1" }));
    expect(result.current.sessions).toEqual([session()]);

    mockUserId = "B";
    await rerender({});
    await act(async () => {});
    expect(result.current.sessions).toEqual([]);
    expect(await AsyncStorage.getItem("gymbro.splitEditing.B")).toBeNull();

    mockUserId = "A";
    await rerender({});
    await act(async () => {});
    expect(result.current.sessions).toEqual([session()]);
    expect(JSON.parse((await AsyncStorage.getItem("gymbro.splitEditing.A")) ?? "{}")).toEqual({
      s1: session(),
    });
  });
});

describe("without the provider", () => {
  it("has no sessions and does nothing", async () => {
    const { result } = await renderHook(() => useSplitEditing());
    expect(result.current.sessions).toEqual([]);
    await expect(result.current.finish("s1")).resolves.toBeUndefined();
    expect(result.current.isFinishing("s1")).toBe(false);
    expect(() => result.current.finishIdle()).not.toThrow();
  });
});
