import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render, screen } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { useEffect } from "react";
import { Text } from "react-native";

import { useActiveWorkout } from "@/hooks/api/workouts";
import { useRestTimer, type UseRestTimerResult } from "@/hooks/useRestTimer";
import { cancelRestNotification, scheduleRestNotification } from "@/lib/restNotifications";
import { RestTimerProvider } from "../RestTimerProvider";

jest.mock("@/lib/supabase", () => ({ supabase: {} }));
jest.mock("expo-localization", () => ({
  useLocales: () => [{ languageCode: "es", languageTag: "es-ES" }],
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  jest.requireActual("@react-native-async-storage/async-storage/jest/async-storage-mock")
);
jest.mock("@/hooks/api/profile", () => ({
  useMyProfile: () => ({ data: { rest_timer_seconds: 90 } }),
}));
jest.mock("@/hooks/api/workouts", () => ({ useActiveWorkout: jest.fn() }));
let mockAuth: { session: { user: { id: string } } | null; isLoading: boolean } = {
  session: { user: { id: "me" } },
  isLoading: false,
};
jest.mock("@/providers/AuthProvider", () => ({ useAuth: () => mockAuth }));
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

const T0 = new Date("2026-12-13T12:00:00.000Z").getTime();

/** The active workout as React Query answers it once fetched. */
const activeWorkout = (id: string | null) =>
  (useActiveWorkout as jest.Mock).mockReturnValue({
    data: id ? { id, routine_id: null, started_at: "2026-12-13T11:30:00.000Z" } : null,
    isSuccess: true,
    fetchStatus: "idle",
  });

// The latest timer the probe rendered, to drive it from the test.
const handle: { current: UseRestTimerResult | null } = { current: null };
const timer = {
  start: (...args: Parameters<UseRestTimerResult["start"]>) => handle.current!.start(...args),
  adjust: (delta: number) => handle.current!.adjust(delta),
  skip: () => handle.current!.skip(),
};
const onComplete = jest.fn();

/** Any screen that reads the rest of workout w1 (the workout screen does the same). */
const Probe = () => {
  const rest = useRestTimer({ workoutId: "w1", onComplete });
  useEffect(() => {
    handle.current = rest;
  });
  return <Text>{`${rest.status} ${rest.formatted}`}</Text>;
};

const mount = async () => {
  const view = await render(
    <RestTimerProvider>
      <Probe />
    </RestTimerProvider>
  );
  // Reading the phone's copy is async.
  await act(async () => {});
  return view;
};

const startRest = async (seconds = 90) => {
  await act(async () => {
    timer.start(seconds, { exercise: "Press banca", setNumber: 2 });
  });
};

const advance = async (ms: number) => {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
};

beforeEach(async () => {
  jest.useFakeTimers();
  jest.setSystemTime(T0);
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockAuth = { session: { user: { id: "me" } }, isLoading: false };
  activeWorkout("w1");
  (scheduleRestNotification as jest.Mock).mockResolvedValue("notif-1");
});

afterEach(() => {
  jest.useRealTimers();
});

describe("RestTimerProvider", () => {
  it("keeps the rest on the phone: a new mount (app reopened) shows the time left by the clock", async () => {
    const first = await mount();
    await startRest(90);
    expect(screen.getByText("resting 1:30")).toBeTruthy();

    await first.unmount();
    // The app was closed for 30 seconds; the end alert is not touched.
    jest.setSystemTime(T0 + 30_000);
    await mount();

    expect(screen.getByText("resting 1:00")).toBeTruthy();
    expect(cancelRestNotification).not.toHaveBeenCalled();

    await advance(12_000);
    expect(screen.getByText("resting 0:48")).toBeTruthy();

    // The restored rest still knows its alert: skipping cancels it.
    await act(async () => {
      timer.skip();
    });
    expect(screen.getByText("idle 0:00")).toBeTruthy();
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
  });

  it("keeps the next set after a reopen, so adjusting reschedules the same alert", async () => {
    const first = await mount();
    await startRest(60);
    await first.unmount();
    await mount();

    await act(async () => {
      timer.adjust(15);
    });

    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");
    expect(scheduleRestNotification).toHaveBeenLastCalledWith(
      expect.objectContaining({ seconds: 75, subtitle: "Siguiente: Press banca · serie 2" })
    );
  });

  it("treats a rest that ended while the app was closed as finished: no countdown, haptic or second alert", async () => {
    const first = await mount();
    await startRest(30);
    await first.unmount();

    jest.setSystemTime(T0 + 45_000);
    const second = await mount();

    expect(screen.getByText("idle 0:00")).toBeTruthy();
    expect(Haptics.notificationAsync).not.toHaveBeenCalled();
    expect(onComplete).not.toHaveBeenCalled();
    expect(cancelRestNotification).not.toHaveBeenCalled();
    expect(scheduleRestNotification).toHaveBeenCalledTimes(1);

    // Nothing is left to restore later either.
    await second.unmount();
    await mount();
    expect(screen.getByText("idle 0:00")).toBeTruthy();
  });

  it("rings once at zero without cancelling the alert, and forgets the rest on the phone", async () => {
    const first = await mount();
    await startRest(15);
    await advance(15_000);

    expect(screen.getByText("ready 0:00")).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(cancelRestNotification).not.toHaveBeenCalled();

    await first.unmount();
    await mount();
    expect(screen.getByText("idle 0:00")).toBeTruthy();
    expect(Haptics.notificationAsync).toHaveBeenCalledTimes(1);
    expect(onComplete).toHaveBeenCalledTimes(1);
  });

  it("forgets a skipped rest, also on the phone", async () => {
    const first = await mount();
    await startRest(90);
    await act(async () => {
      timer.skip();
    });
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");

    await first.unmount();
    await mount();
    expect(screen.getByText("idle 0:00")).toBeTruthy();
  });

  it.each([
    ["finished or discarded (no active workout)", null],
    ["another workout became the active one", "w2"],
  ])("clears the rest and cancels its alert when the workout is %s", async (_case, next) => {
    const view = await mount();
    await startRest(90);
    expect(screen.getByText("resting 1:30")).toBeTruthy();

    activeWorkout(next);
    await view.rerender(
      <RestTimerProvider>
        <Probe />
      </RestTimerProvider>
    );
    await act(async () => {});

    expect(screen.getByText("idle 0:00")).toBeTruthy();
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");

    await view.unmount();
    activeWorkout("w1");
    await mount();
    expect(screen.getByText("idle 0:00")).toBeTruthy();
  });

  it("keeps the rest while the active workout is still being read", async () => {
    const view = await mount();
    await startRest(90);

    (useActiveWorkout as jest.Mock).mockReturnValue({
      data: null,
      isSuccess: true,
      fetchStatus: "fetching",
    });
    await view.rerender(
      <RestTimerProvider>
        <Probe />
      </RestTimerProvider>
    );
    await act(async () => {});

    expect(screen.getByText("resting 1:30")).toBeTruthy();
    expect(cancelRestNotification).not.toHaveBeenCalled();
  });

  it("clears the rest and cancels its alert on logout", async () => {
    const view = await mount();
    await startRest(90);

    mockAuth = { session: null, isLoading: false };
    await view.rerender(
      <RestTimerProvider>
        <Probe />
      </RestTimerProvider>
    );
    await act(async () => {});

    expect(screen.getByText("idle 0:00")).toBeTruthy();
    expect(cancelRestNotification).toHaveBeenCalledWith("notif-1");

    await view.unmount();
    mockAuth = { session: { user: { id: "me" } }, isLoading: false };
    await mount();
    expect(screen.getByText("idle 0:00")).toBeTruthy();
  });

  it("does not show another workout's rest", async () => {
    await mount();
    await act(async () => {
      timer.start(90);
    });

    const Other = () => {
      const other = useRestTimer({ workoutId: "w2" });
      return <Text>{`otro ${other.status}`}</Text>;
    };
    await render(
      <RestTimerProvider>
        <Other />
      </RestTimerProvider>
    );
    await act(async () => {});
    expect(screen.getByText("otro idle")).toBeTruthy();
  });
});
