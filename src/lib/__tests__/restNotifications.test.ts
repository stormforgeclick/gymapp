import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import {
  REST_CHANNEL_ID,
  cancelRestNotification,
  configureRestNotifications,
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
});

afterEach(() => {
  setOS(originalOS);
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

  it("requests permissions on iOS without creating an Android channel, and returns null if denied", async () => {
    setOS("ios");
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({ status: "undetermined" });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "denied" });

    await expect(scheduleRestNotification(baseInput)).resolves.toBeNull();
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();

    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({ status: "granted" });
    await expect(scheduleRestNotification(baseInput)).resolves.toBe("notif-123");
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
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
});
