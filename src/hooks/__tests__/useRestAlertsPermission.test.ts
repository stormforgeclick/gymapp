import { act, renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

import { enableRestAlerts, getRestAlertsPermission } from "@/lib/restNotifications";
import { useRestAlertsPermission } from "../useRestAlertsPermission";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/lib/restNotifications", () => ({
  getRestAlertsPermission: jest.fn(() => Promise.resolve("granted")),
  enableRestAlerts: jest.fn(() => Promise.resolve("granted")),
}));

let appStateListeners: ((state: AppStateStatus) => void)[] = [];

beforeEach(() => {
  jest.clearAllMocks();
  appStateListeners = [];
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    appStateListeners.push(listener);
    return {
      remove: jest.fn(() => {
        appStateListeners = appStateListeners.filter((item) => item !== listener);
      }),
    };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe("useRestAlertsPermission", () => {
  it("reads the permission on mount", async () => {
    (getRestAlertsPermission as jest.Mock).mockResolvedValue("blocked");
    const { result } = await renderHook(() => useRestAlertsPermission());

    expect(result.current.permission).toBe("blocked");
    expect(enableRestAlerts).not.toHaveBeenCalled();
  });

  it("re-checks when the app returns to the foreground, and stops listening on unmount", async () => {
    (getRestAlertsPermission as jest.Mock).mockResolvedValue("blocked");
    const { result, unmount } = await renderHook(() => useRestAlertsPermission());
    expect(result.current.permission).toBe("blocked");

    (getRestAlertsPermission as jest.Mock).mockResolvedValue("granted");
    await act(async () => {
      appStateListeners.forEach((listener) => listener("background"));
    });
    expect(result.current.permission).toBe("blocked");

    await act(async () => {
      appStateListeners.forEach((listener) => listener("active"));
    });
    expect(result.current.permission).toBe("granted");

    await unmount();
    expect(appStateListeners).toHaveLength(0);
  });

  it("enables alerts with the localized channel name and keeps the resulting state", async () => {
    (getRestAlertsPermission as jest.Mock).mockResolvedValue("askable");
    (enableRestAlerts as jest.Mock).mockResolvedValue("granted");
    const { result } = await renderHook(() => useRestAlertsPermission());
    expect(result.current.permission).toBe("askable");

    await act(async () => {
      await result.current.enable();
    });

    expect(enableRestAlerts).toHaveBeenCalledWith("Descanso entre series");
    expect(result.current.permission).toBe("granted");
  });
});
