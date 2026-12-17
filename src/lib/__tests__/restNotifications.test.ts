import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

import {
  LEGACY_ONGOING_CHANNEL_ID,
  LEGACY_REST_CHANNEL_ID,
  REST_CHANNEL_ID,
  cancelRestNotification,
  configureRestNotifications,
  enableRestAlerts,
  getRestAlertsPermission,
  scheduleRestNotification,
} from "../restNotifications";

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 6, LOW: 2 },
  AndroidNotificationPriority: { HIGH: "high", LOW: "low" },
  AndroidNotificationVisibility: { PUBLIC: 1 },
  SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" },
  DEFAULT_ACTION_IDENTIFIER: "expo.modules.notifications.actions.DEFAULT",
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  deleteNotificationChannelAsync: jest.fn(() => Promise.resolve()),
  setNotificationCategoryAsync: jest.fn(() => Promise.resolve(null)),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve("notif-123")),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
  dismissNotificationAsync: jest.fn(() => Promise.resolve()),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
}));

const originalOS = Platform.OS;
const setOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: os });
};

const VIBRATION = [0, 500, 250, 500, 250, 500];

const baseInput = {
  seconds: 90,
  title: "¡Se acabó el descanso!",
  body: "Vuelve y dale con tu siguiente serie.",
  channelName: "Descanso entre series",
  subtitle: "Siguiente: Press inclinado · serie 3" as string | null,
  color: "#4D6600",
};

const scheduleCalls = () =>
  (Notifications.scheduleNotificationAsync as jest.Mock).mock.calls.map(([request]) => request);

beforeEach(() => {
  jest.clearAllMocks();
  setOS("android");
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (Notifications.scheduleNotificationAsync as jest.Mock).mockImplementation(
    async (request: { identifier: string }) => request.identifier
  );
  (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockResolvedValue(undefined);
  (Notifications.dismissNotificationAsync as jest.Mock).mockResolvedValue(undefined);
  (Notifications.setNotificationChannelAsync as jest.Mock).mockResolvedValue(null);
  (Notifications.deleteNotificationChannelAsync as jest.Mock).mockResolvedValue(undefined);
  (Notifications.setNotificationCategoryAsync as jest.Mock).mockResolvedValue(null);
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
});

afterEach(() => {
  setOS(originalOS);
  jest.restoreAllMocks();
});

describe("restNotifications", () => {
  it("configures foreground notification behavior once: the rest-complete alert shows and rings", async () => {
    configureRestNotifications();
    configureRestNotifications();

    expect(Notifications.setNotificationHandler).toHaveBeenCalledTimes(1);
    const handler = (Notifications.setNotificationHandler as jest.Mock).mock.calls[0][0];
    await expect(handler.handleNotification()).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
  });

  // S1: the end alert keeps the new copy, the next set, the accent color and the stronger vibration.
  it("schedules the rest-complete alert with the next set, the accent color and the vibration", async () => {
    const id = await scheduleRestNotification({ ...baseInput, seconds: 0.4 });

    expect(scheduleCalls()).toEqual([
      {
        identifier: id,
        content: {
          title: baseInput.title,
          body: baseInput.body,
          subtitle: baseInput.subtitle,
          color: baseInput.color,
          sound: "default",
          priority: Notifications.AndroidNotificationPriority.HIGH,
          vibrate: VIBRATION,
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          channelId: REST_CHANNEL_ID,
          seconds: 1,
          repeats: false,
        },
      },
    ]);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("returns null on web or non-positive durations", async () => {
    setOS("web");
    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.setNotificationCategoryAsync).not.toHaveBeenCalled();

    setOS("android");
    await expect(scheduleRestNotification({ ...baseInput, seconds: 0 })).resolves.toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  // Asked by the user: no notification when the rest starts, only the end alert.
  it("starting a rest only schedules the end alert: nothing is shown right away and it has no buttons", async () => {
    const id = await scheduleRestNotification(baseInput);

    expect(scheduleCalls()).toHaveLength(1);
    const [end] = scheduleCalls();
    expect(id).toBe(end.identifier);
    expect(end.trigger).toEqual(
      expect.objectContaining({ type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL })
    );
    expect(end.content).not.toHaveProperty("categoryIdentifier");
    expect(Notifications.setNotificationCategoryAsync).not.toHaveBeenCalled();
    // The quiet channel the previous version created is removed from the phone.
    expect(Notifications.deleteNotificationChannelAsync).toHaveBeenCalledWith("rest-ongoing");
  });

  // S1: a channel can't change once created, so the stronger one is a new channel.
  it("creates the new rest channel with a stronger vibration and public lock screen, and removes the old one", async () => {
    await scheduleRestNotification(baseInput);

    expect(REST_CHANNEL_ID).toBe("rest-timer-v2");
    expect(LEGACY_REST_CHANNEL_ID).toBe("rest-timer");
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(REST_CHANNEL_ID, {
      name: baseInput.channelName,
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      enableVibrate: true,
      vibrationPattern: VIBRATION,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
    expect(Notifications.deleteNotificationChannelAsync).toHaveBeenCalledWith("rest-timer");
    expect(LEGACY_ONGOING_CHANNEL_ID).toBe("rest-ongoing");
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
  });

  it("still schedules when removing the old channel fails", async () => {
    (Notifications.deleteNotificationChannelAsync as jest.Mock).mockRejectedValue(new Error("nope"));

    await expect(scheduleRestNotification(baseInput)).resolves.toEqual(expect.any(String));
    expect(scheduleCalls()).toHaveLength(1);
  });

  it("leaves out the subtitle when there is no next set and the color when none is given", async () => {
    await scheduleRestNotification({ ...baseInput, subtitle: null, color: undefined });

    for (const request of scheduleCalls()) {
      expect(request.content).not.toHaveProperty("subtitle");
      expect(request.content).not.toHaveProperty("color");
    }
  });

  it("gives every rest its own identifier", async () => {
    const first = await scheduleRestNotification(baseInput);
    const second = await scheduleRestNotification(baseInput);

    expect(first).not.toBe(second);
  });

  // #67: never prompts mid-workout.
  it("never shows the permission prompt while scheduling: shows nothing unless already granted", async () => {
    setOS("ios");
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
      canAskAgain: true,
    });

    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.setNotificationCategoryAsync).not.toHaveBeenCalled();

    setOS("android");
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
      canAskAgain: false,
    });
    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
      REST_CHANNEL_ID,
      expect.anything()
    );
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("catches native scheduling failures and returns null", async () => {
    (Notifications.scheduleNotificationAsync as jest.Mock).mockRejectedValue(new Error("native unavailable"));

    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
  });

  it("cancels the scheduled alert, safely, skipping null or web", async () => {
    await cancelRestNotification(null);
    setOS("web");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();

    setOS("android");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("notif-123");
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();

    (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockRejectedValue(new Error("gone"));
    await expect(cancelRestNotification("notif-123")).resolves.toBeUndefined();
  });

  describe("rest alerts permission", () => {
    it("reports granted, askable, blocked, and unsupported on web or native failure", async () => {
      await expect(getRestAlertsPermission()).resolves.toBe("granted");

      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "undetermined",
        canAskAgain: true,
      });
      await expect(getRestAlertsPermission()).resolves.toBe("askable");

      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "denied",
        canAskAgain: false,
      });
      await expect(getRestAlertsPermission()).resolves.toBe("blocked");

      (Notifications.getPermissionsAsync as jest.Mock).mockRejectedValue(new Error("no module"));
      await expect(getRestAlertsPermission()).resolves.toBe("unsupported");

      setOS("web");
      await expect(getRestAlertsPermission()).resolves.toBe("unsupported");
      expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    });

    it("does nothing when alerts are already granted", async () => {
      await expect(enableRestAlerts("Descanso")).resolves.toBe("granted");
      expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
      expect(Linking.openSettings).not.toHaveBeenCalled();
    });

    it("creates the Android channel and then asks when the OS can still ask", async () => {
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "undetermined",
        canAskAgain: true,
      });
      const order: string[] = [];
      (Notifications.setNotificationChannelAsync as jest.Mock).mockImplementation(async () => {
        order.push("channel");
        return null;
      });
      (Notifications.requestPermissionsAsync as jest.Mock).mockImplementation(async () => {
        order.push("request");
        return { status: "granted", canAskAgain: true };
      });

      await expect(enableRestAlerts("Descanso")).resolves.toBe("granted");
      expect(order).toEqual(["channel", "request"]);
      expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(
        REST_CHANNEL_ID,
        expect.objectContaining({ name: "Descanso" })
      );
      expect(Linking.openSettings).not.toHaveBeenCalled();
    });

    it("asks on iOS without a channel and reports the answer", async () => {
      setOS("ios");
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "undetermined",
        canAskAgain: true,
      });
      (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "denied",
        canAskAgain: false,
      });

      await expect(enableRestAlerts("Descanso")).resolves.toBe("blocked");
      expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
      expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    });

    it("opens the system settings when the OS can no longer ask", async () => {
      (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
        status: "denied",
        canAskAgain: false,
      });

      await expect(enableRestAlerts("Descanso")).resolves.toBe("blocked");
      expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
      expect(Linking.openSettings).toHaveBeenCalledTimes(1);
    });

    it("is unsupported on web and when the native module fails", async () => {
      setOS("web");
      await expect(enableRestAlerts("Descanso")).resolves.toBe("unsupported");
      expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();

      setOS("android");
      (Notifications.getPermissionsAsync as jest.Mock).mockRejectedValue(new Error("no module"));
      await expect(enableRestAlerts("Descanso")).resolves.toBe("unsupported");
      expect(Linking.openSettings).not.toHaveBeenCalled();
    });
  });
});
