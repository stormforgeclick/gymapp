import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { AppState, type AppStateStatus } from "react-native";

import { useMyProfile } from "@/hooks/api/profile";
import {
  addRestActionListener,
  cancelRestNotification,
  endRestOngoingNotification,
  formatRestEndTime,
  scheduleRestNotification,
  type RestAction,
} from "@/lib/restNotifications";
import { useRestTimer, type UseRestTimerOptions } from "../useRestTimer";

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
  endRestOngoingNotification: jest.fn(() => Promise.resolve()),
  formatRestEndTime: jest.fn(() => "14:32"),
  addRestActionListener: jest.fn(() => jest.fn()),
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
let removeActionListener: jest.Mock;
const pressAction = async (action: RestAction) => {
  const { calls } = (addRestActionListener as jest.Mock).mock;
  const onAction = calls[calls.length - 1][0];
  await act(async () => {
    onAction(action);
  });
};

beforeEach(() => {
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
  (formatRestEndTime as jest.Mock).mockReturnValue("14:32");
  removeActionListener = jest.fn();
  (addRestActionListener as jest.Mock).mockReturnValue(removeActionListener);
});

const NOW = new Date("2026-12-13T12:00:00.000Z").getTime();

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

describe("useRestTimer", () => {
  it("reads the profile rest duration, falls back to 90s when absent, and honors override", async () => {
    (useMyProfile as jest.Mock).mockReturnValue({ data: undefined });
    const fallback = await renderHook(() => useRestTimer());
    expect(fallback.result.current.defaultSeconds).toBe(90);
    expect(fallback.result.current.status).toBe("idle");

    (useMyProfile as jest.Mock).mockReturnValue({ data: { rest_timer_seconds: 120 } });
    const fromProfile = await renderHook(() => useRestTimer());
    expect(fromProfile.result.current.defaultSeconds).toBe(120);

    const overridden = await renderHook(() => useRestTimer({ defaultSeconds: 45 }));
    expect(overridden.result.current.defaultSeconds).toBe(45);
  });

  it("starts resting, schedules notification, counts down to ready, plays haptic, and calls onComplete once", async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 30, onComplete }));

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
      ongoingTitle: "Descansando hasta 14:32",
      ongoingBody: "Te avisamos cuando toque la siguiente serie.",
      ongoingChannelName: "Descanso en curso",
      subtitle: null,
      addLabel: "+30 s",
      skipLabel: "Saltar",
      color: undefined,
    });
    expect(formatRestEndTime).toHaveBeenCalledWith(NOW + 30_000, "es-ES");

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
    // The end notification replaces the ongoing one; it is not cancelled.
    expect(endRestOngoingNotification).toHaveBeenCalledWith("notif-1");
    expect(cancelRestNotification).not.toHaveBeenCalled();
  });

  // S1: "Siguiente: {ejercicio} · serie {n}" on both notifications, in the accent color.
  it("shows the next set as subtitle and the accent color, and keeps them when the rest is adjusted", async () => {
    const { result } = await renderHook(() =>
      useRestTimer({ defaultSeconds: 60, notificationColor: "#4D6600" })
    );

    await act(async () => {
      result.current.start(undefined, { exercise: "Press inclinado", setNumber: 3 });
    });
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        seconds: 60,
        subtitle: "Siguiente: Press inclinado · serie 3",
        color: "#4D6600",
        ongoingTitle: "Descansando hasta 14:32",
      })
    );

    (formatRestEndTime as jest.Mock).mockReturnValue("14:33");
    await act(async () => {
      result.current.adjust(30);
    });
    expect(formatRestEndTime).toHaveBeenLastCalledWith(NOW + 90_000, "es-ES");
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({
        seconds: 90,
        subtitle: "Siguiente: Press inclinado · serie 3",
        ongoingTitle: "Descansando hasta 14:33",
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

  // S1: the notification's "+30 s" and "Saltar" act on the running timer.
  it("applies the notification's +30 s and Saltar actions to the running timer", async () => {
    const { result, unmount } = await renderHook(() => useRestTimer({ defaultSeconds: 60 }));
    expect(addRestActionListener).toHaveBeenCalledTimes(1);

    // Nothing is running yet: no effect.
    await pressAction("add");
    expect(result.current.status).toBe("idle");
    expect(scheduleRestNotification).not.toHaveBeenCalled();

    await act(async () => {
      result.current.start();
    });
    await act(async () => {
      jest.advanceTimersByTime(10_000);
    });
    expect(result.current.remainingSeconds).toBe(50);

    (scheduleRestNotification as jest.Mock).mockResolvedValueOnce("notif-2");
    await pressAction("add");
    expect(result.current.status).toBe("resting");
    expect(result.current.remainingSeconds).toBe(80);
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ seconds: 80 })
    );

    await pressAction("skip");
    expect(result.current.status).toBe("idle");
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-2");

    await unmount();
    expect(removeActionListener).toHaveBeenCalledTimes(1);
  });

  // S1: best effort, a notification failure never breaks the timer.
  it("keeps counting when the notification fails", async () => {
    (scheduleRestNotification as jest.Mock).mockRejectedValue(new Error("native"));
    const onComplete = jest.fn();
    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 15, onComplete }));

    await act(async () => {
      result.current.start();
    });
    expect(result.current.status).toBe("resting");
    await act(async () => {
      jest.advanceTimersByTime(15_000);
    });
    expect(result.current.status).toBe("ready");
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(endRestOngoingNotification).not.toHaveBeenCalled();
  });

  it("adjusts remaining time (+15 / -15), reschedules notification, and finishes immediately when adjusted to 0", async () => {
    const onComplete = jest.fn();
    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 30, onComplete }));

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
    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 60 }));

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

    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 45 }));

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
    const { result } = await renderHook(() => useRestTimer({ defaultSeconds: 30, onComplete }));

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

  it("cancels pending notification on unmount", async () => {
    const { result, unmount } = await renderHook(
      (props: UseRestTimerOptions) => useRestTimer(props),
      { initialProps: { defaultSeconds: 45 } }
    );

    await act(async () => {
      result.current.start();
    });

    await unmount();
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
  });
});
