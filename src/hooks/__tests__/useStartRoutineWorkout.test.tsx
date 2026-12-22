import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { useActiveWorkout } from "@/hooks/api/workouts";
import { useStartRoutineWorkout } from "../useStartRoutineWorkout";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));

const mockToast = jest.fn();
jest.mock("@/providers/ToastProvider", () => ({ useToast: () => ({ show: mockToast }) }));
const mockDialog = jest.fn();
jest.mock("@/providers/DialogProvider", () => ({ useDialog: () => ({ show: mockDialog }) }));
jest.mock("@/hooks/api/routines", () => ({ useRoutines: () => ({ data: [] }) }));

// Starting goes through React Query as the app's hook does: offline it waits (paused).
const mockStartWorkout = jest.fn();
const mockDiscardWorkout = jest.fn();
jest.mock("@/hooks/api/workouts", () => {
  const { useMutation } = jest.requireActual("@tanstack/react-query");
  return {
    useActiveWorkout: jest.fn(),
    useStartWorkout: () => useMutation({ mutationFn: (id: string) => mockStartWorkout(id) }),
    useDiscardWorkout: () => useMutation({ mutationFn: (id: string) => mockDiscardWorkout(id) }),
  };
});

const routine = { id: "r1", name: "Empuje", quantity: 3 };
const offlineNotice = "Necesitas conexión para empezar un entreno";

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  jest.clearAllMocks();
  client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  (useActiveWorkout as jest.Mock).mockReturnValue({ data: null });
  mockStartWorkout.mockResolvedValue("w1");
});

afterEach(() => {
  jest.restoreAllMocks();
  client.clear();
  onlineManager.setOnline(true);
});

describe("useStartRoutineWorkout offline (S3)", () => {
  it("tells the person a connection is needed and does not lock the buttons", async () => {
    onlineManager.setOnline(false);
    const { result } = await renderHook(() => useStartRoutineWorkout(), { wrapper });

    await act(async () => result.current.start(routine));

    expect(mockToast).toHaveBeenCalledWith(offlineNotice, { tone: "error" });
    expect(mockStartWorkout).not.toHaveBeenCalled();
    expect(result.current.isStarting).toBe(false);
    expect(client.getMutationCache().getAll()).toHaveLength(0);
  });

  it("does not lock the buttons when a start ends up waiting for the connection", async () => {
    onlineManager.setOnline(false);
    // The connection drops right after the check.
    jest.spyOn(onlineManager, "isOnline").mockReturnValueOnce(true);
    const { result } = await renderHook(() => useStartRoutineWorkout(), { wrapper });

    await act(async () => result.current.start(routine));

    expect(mockStartWorkout).not.toHaveBeenCalled();
    expect(result.current.isStarting).toBe(false);
  });

  it("offline, discarding another workout to start this one also asks for a connection", async () => {
    (useActiveWorkout as jest.Mock).mockReturnValue({
      data: { id: "w0", routine_id: "r0", started_at: "x" },
    });
    onlineManager.setOnline(false);
    const { result } = await renderHook(() => useStartRoutineWorkout(), { wrapper });

    await act(async () => result.current.start(routine));
    const discard = mockDialog.mock.calls[0][0].actions.find(
      (action: { variant?: string }) => action.variant === "destructive"
    );
    await act(async () => discard.onPress());

    expect(mockToast).toHaveBeenCalledWith(offlineNotice, { tone: "error" });
    expect(mockDiscardWorkout).not.toHaveBeenCalled();
    expect(result.current.isStarting).toBe(false);
  });

  // A workout already started opens offline, as today.
  it("opens the workout already started for that routine, offline", async () => {
    (useActiveWorkout as jest.Mock).mockReturnValue({
      data: { id: "w1", routine_id: "r1", started_at: "x" },
    });
    onlineManager.setOnline(false);
    const { result } = await renderHook(() => useStartRoutineWorkout(), { wrapper });

    await act(async () => result.current.start(routine));

    expect(mockPush).toHaveBeenCalledWith({ pathname: "/workout/[id]", params: { id: "w1" } });
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("starts the workout and opens it online", async () => {
    const { result } = await renderHook(() => useStartRoutineWorkout(), { wrapper });

    await act(async () => result.current.start(routine));

    expect(mockStartWorkout).toHaveBeenCalledWith("r1");
    expect(mockPush).toHaveBeenCalledWith({ pathname: "/workout/[id]", params: { id: "w1" } });
    expect(mockToast).not.toHaveBeenCalled();
  });
});
