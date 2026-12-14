import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

import {
  REST_CHANNEL_ID,
  cancelRestNotification,
  configureRestNotifications,
  enableRestAlerts,
  getRestAlertsPermission,
  scheduleRestNotification,
} from "../restNotifications";

jest.mock("expo-notifications", () => ({
  AndroidImportance: { HIGH: 6 },
  AndroidNotificationPriority: { HIGH: "high" },
  SchedulableTriggerInputTypes: { TIME_INTERVAL: "timeInterval" },
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(() => Promise.resolve(null)),
  getPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
  requestPermissionsAsync: jest.fn(() => Promise.resolve({ status: "granted" })),
  scheduleNotificationAsync: jest.fn(() => Promise.resolve("notif-123")),
  cancelScheduledNotificationAsync: jest.fn(() => Promise.resolve()),
}));

const originalOS = Platform.OS;
const setOS = (os: typeof Platform.OS) => {
  Object.defineProperty(Platform, "OS", { configurable: true, value: os });
};

const baseInput = {
  seconds: 90,
  title: "¡Descanso terminado!",
  body: "Toca para iniciar tu siguiente serie.",
  channelName: "Descanso entre series",
};

beforeEach(() => {
  jest.clearAllMocks();
  setOS("android");
  (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
  (Notifications.scheduleNotificationAsync as jest.Mock).mockResolvedValue("notif-123");
  (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockResolvedValue(undefined);
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
});

afterEach(() => {
  setOS(originalOS);
  jest.restoreAllMocks();
});

describe("restNotifications", () => {
  it("configures foreground notification behavior once", async () => {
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

  it("returns null on web or non-positive durations", async () => {
    setOS("web");
    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();

    setOS("android");
    await expect(scheduleRestNotification({ ...baseInput, seconds: 0 })).resolves.toBeNull();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("creates the Android channel before checking permissions and schedules the notification", async () => {
    await expect(scheduleRestNotification({ ...baseInput, seconds: 0.4 })).resolves.toBe("notif-123");

    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(REST_CHANNEL_ID, {
      name: baseInput.channelName,
      importance: Notifications.AndroidImportance.HIGH,
      sound: "default",
      vibrationPattern: [0, 250, 250, 250],
    });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith({
      content: {
        title: baseInput.title,
        body: baseInput.body,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        channelId: REST_CHANNEL_ID,
        seconds: 1,
        repeats: false,
      },
    });
  });

  it("never shows the permission prompt while scheduling: returns null unless already granted", async () => {
    setOS("ios");
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
      canAskAgain: true,
    });

    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();

    setOS("android");
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
      canAskAgain: false,
    });
    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
  });

  it("catches native scheduling failures and returns null", async () => {
    (Notifications.scheduleNotificationAsync as jest.Mock).mockRejectedValue(new Error("native unavailable"));

    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
  });

  it("cancels scheduled notifications safely on native and skips null or web", async () => {
    await cancelRestNotification(null);
    setOS("web");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();

    setOS("android");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("notif-123");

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
