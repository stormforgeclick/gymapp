import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, renderHook, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { createElement } from "react";
import { AppState, Text, type AppStateStatus } from "react-native";

import { useMyProfile } from "@/hooks/api/profile";
import { cancelRestNotification, scheduleRestNotification } from "@/lib/restNotifications";
import { RestTimerProvider } from "@/providers/RestTimerProvider";
import { useRestTimer, type UseRestTimerOptions, type UseRestTimerResult } from "../useRestTimer";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/hooks/api/profile", () => ({
  useMyProfile: jest.fn(),
}));
jest.mock("@/lib/restNotifications", () => ({
  scheduleRestNotification: jest.fn(() => Promise.resolve("notif-1")),
  cancelRestNotification: jest.fn(() => Promise.resolve()),
}));
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
  AndroidHaptics: { Confirm: "confirm", Virtual_Key: "virtual-key" },
}));

let appStateListeners: ((state: AppStateStatus) => void)[] = [];

// The countdown lives in the provider above the navigator; the hook reads and drives it.
const renderTimer = (options?: UseRestTimerOptions) =>
  renderHook(() => useRestTimer(options), { wrapper: RestTimerProvider });

beforeEach(async () => {
  // The rest is kept on the phone; each test starts without one.
  await AsyncStorage.clear();
  jest.useFakeTimers();
  jest.setSystemTime(new Date("2026-12-13T12:00:00.000Z"));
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
  (useMyProfile as jest.Mock).mockReturnValue({ data: { rest_timer_seconds: 90 } });
  (scheduleRestNotification as jest.Mock).mockResolvedValue("notif-1");
  (cancelRestNotification as jest.Mock).mockResolvedValue(undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("useRestTimer", () => {
  it("reads the profile rest duration, falls back to 90s when absent, and honors override", async () => {
    (useMyProfile as jest.Mock).mockReturnValue({ data: undefined });
    const fallback = await renderTimer();
    expect(fallback.result.current.defaultSeconds).toBe(90);
    expect(fallback.result.current.status).toBe("idle");

    (useMyProfile as jest.Mock).mockReturnValue({ data: { rest_timer_seconds: 120 } });
    const fromProfile = await renderTimer();
    expect(fromProfile.result.current.defaultSeconds).toBe(120);

    const overridden = await renderTimer({ defaultSeconds: 45 });
    expect(overridden.result.current.defaultSeconds).toBe(45);
  });

  it("starts resting, schedules notification, counts down to ready, plays haptic, and calls onComplete once", async () => {
    const onComplete = jest.fn();
    const { result } = await renderTimer({ defaultSeconds: 30, onComplete });

    await act(async () => {
      result.current.start();
    });

    expect(result.current.status).toBe("resting");
    expect(result.current.totalSeconds).toBe(30);
    expect(result.current.remainingSeconds).toBe(30);
    expect(result.current.formatted).toBe("0:30");
    expect(scheduleRestNotification).toHaveBeenCalledWith({
      seconds: 30,
      title: "¡Se acabó el descanso!",
      body: "Vuelve y dale con tu siguiente serie.",
      channelName: "Descanso entre series",
      subtitle: null,
      color: undefined,
    });

    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(result.current.remainingSeconds).toBe(20);
    expect(result.current.formatted).toBe("0:20");

    await act(async () => {
      jest.advanceTimersByTime(20_000);
    });
    expect(result.current.status).toBe("ready");
    expect(result.current.remainingSeconds).toBe(0);
    expect(result.current.formatted).toBe("0:00");
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    // The end alert fires on its own: it is never cancelled when the rest ends.
    expect(cancelRestNotification).not.toHaveBeenCalled();
  });

  // S1: "Siguiente: {ejercicio} · serie {n}" on the rest-complete alert, in the accent color.
  it("shows the next set as subtitle and the accent color, and keeps them when the rest is adjusted", async () => {
    const { result } = await renderTimer({ defaultSeconds: 60, notificationColor: "#4D6600" });

    await act(async () => {
      result.current.start(undefined, { exercise: "Press inclinado", setNumber: 3 });
    });
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        seconds: 60,
        subtitle: "Siguiente: Press inclinado · serie 3",
        color: "#4D6600",
      })
    );

    await act(async () => {
      result.current.adjust(30);
    });
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        seconds: 90,
        subtitle: "Siguiente: Press inclinado · serie 3",
      })
    );

    // A later rest with no next set has no subtitle.
    await act(async () => {
      result.current.skip();
    });
    await act(async () => {
      result.current.start(45, null);
    });
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ seconds: 45, subtitle: null })
    );
  });

  // S1: best effort, a notification failure never breaks the timer.
  it("keeps counting when the notification fails", async () => {
    (scheduleRestNotification as jest.Mock).mockRejectedValue(new Error("native"));
    const onComplete = jest.fn();
    const { result } = await renderTimer({ defaultSeconds: 15, onComplete });

    await act(async () => {
      result.current.start();
    });
    expect(result.current.status).toBe("resting");
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(result.current.status).toBe("ready");
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("adjusts remaining time (+15 / -15), reschedules notification, and finishes immediately when adjusted to 0", async () => {
    const onComplete = jest.fn();
    const { result } = await renderTimer({ defaultSeconds: 30, onComplete });

    // Calling adjust while idle is a no-op.
    await act(async () => {
      result.current.adjust(15);
    });
    expect(result.current.status).toBe("idle");

    await act(async () => {
      result.current.start();
    });

    (scheduleRestNotification as jest.Mock).mockResolvedValueOnce("notif-2");
    await act(async () => {
      result.current.adjust(15);
    });

    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
    expect(result.current.remainingSeconds).toBe(45);
    expect(result.current.totalSeconds).toBe(45);
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ seconds: 45 })
    );

    await act(async () => {
      result.current.adjust(-60);
    });

    expect(cancelRestNotification).toHaveBeenCalledWith("notif-2");
    expect(result.current.status).toBe("ready");
    expect(result.current.remainingSeconds).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("skips, resets, and acknowledges ready state while cancelling scheduled notifications", async () => {
    const { result } = await renderTimer({ defaultSeconds: 60 });

    await act(async () => {
      result.current.start();
    });

    await act(async () => {
      result.current.skip();
    });
    expect(result.current.status).toBe("idle");
    expect(result.current.remainingSeconds).toBe(0);
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");

    await act(async () => {
      result.current.start(15);
    });
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(result.current.status).toBe("ready");

    await act(async () => {
      result.current.acknowledge();
    });
    expect(result.current.status).toBe("idle");

    await act(async () => {
      result.current.start(20);
    });
    await act(async () => {
      result.current.reset();
    });
    expect(result.current.status).toBe("idle");
  });

  it("cancels a late async notification if skip() ran before scheduleRestNotification resolved", async () => {
    let resolveSchedule!: (id: string | null) => void;
    (scheduleRestNotification as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveSchedule = resolve;
        })
    );

    const { result } = await renderTimer({ defaultSeconds: 45 });

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      result.current.skip();
    });

    await act(async () => {
      resolveSchedule("notif-late");
    });

    expect(cancelRestNotification).toHaveBeenCalledWith("notif-late");
  });

  it("syncs immediately when returning from background via AppState", async () => {
    const onComplete = jest.fn();
    const { result } = await renderTimer({ defaultSeconds: 30, onComplete });

    await act(async () => {
      result.current.start();
    });

    // Simulate OS suspending JS timers while 35s pass in the background.
    await act(async () => {
      jest.setSystemTime(new Date("2026-12-13T12:00:35.000Z"));
      appStateListeners.forEach((listener) => listener("active"));
    });

    expect(result.current.status).toBe("ready");
    expect(result.current.remainingSeconds).toBe(0);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  // S2 (T2): the rest outlives the screen that started it. Before, unmounting the hook
  // cancelled the end alert; now only skip/reset (or the provider's own clears) do.
  it("keeps the pending notification and the countdown when the screen using it unmounts", async () => {
    let timer!: UseRestTimerResult;
    const Screen = () => {
      timer = useRestTimer({ defaultSeconds: 45 });
      return createElement(Text, null, `${timer.status} ${timer.formatted}`);
    };
    const tree = (showScreen: boolean) =>
      createElement(RestTimerProvider, null, showScreen ? createElement(Screen) : null);

    const view = await render(tree(true));
    await act(async () => {
      timer.start();
    });

    await view.rerender(tree(false));
    expect(cancelRestNotification).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    await view.rerender(tree(true));
    expect(screen.getByText("resting 0:30")).toBeTruthy();
    expect(cancelRestNotification).not.toHaveBeenCalled();
  });
});
