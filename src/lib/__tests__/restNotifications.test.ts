import * as Localization from "expo-localization";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

import {
  LEGACY_REST_CHANNEL_ID,
  REST_ACTION_ADD_ID,
  REST_ACTION_SKIP_ID,
  REST_CATEGORY_ID,
  REST_CHANNEL_ID,
  REST_ONGOING_CHANNEL_ID,
  addRestActionListener,
  cancelRestNotification,
  configureRestNotifications,
  enableRestAlerts,
  endRestOngoingNotification,
  formatRestEndTime,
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

jest.mock("expo-localization", () => ({
  getCalendars: jest.fn(() => [{ uses24hourClock: null }]),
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
  ongoingTitle: "Descansando hasta 14:32",
  ongoingBody: "Te avisamos cuando toque la siguiente serie.",
  ongoingChannelName: "Descanso en curso",
  subtitle: "Siguiente: Press inclinado · serie 3" as string | null,
  addLabel: "+30 s",
  skipLabel: "Saltar",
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
  (Localization.getCalendars as jest.Mock).mockReturnValue([{ uses24hourClock: null }]);
  jest.spyOn(Linking, "openSettings").mockResolvedValue(undefined);
});

afterEach(() => {
  setOS(originalOS);
  jest.restoreAllMocks();
});

describe("restNotifications", () => {
  it("configures foreground notification behavior once: the ongoing rest stays quiet in the list", async () => {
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
    await expect(
      handler.handleNotification({ request: { content: { data: { restTimer: "complete" } } } })
    ).resolves.toEqual({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    });
    await expect(
      handler.handleNotification({ request: { content: { data: { restTimer: "ongoing" } } } })
    ).resolves.toEqual({
      shouldShowBanner: false,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    });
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
    // The ongoing rest has its own quiet channel, so it neither rings nor vibrates.
    expect(Notifications.setNotificationChannelAsync).toHaveBeenCalledWith(REST_ONGOING_CHANNEL_ID, {
      name: baseInput.ongoingChannelName,
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      enableVibrate: false,
      vibrationPattern: null,
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    });
  });

  it("still schedules when removing the old channel fails", async () => {
    (Notifications.deleteNotificationChannelAsync as jest.Mock).mockRejectedValue(new Error("nope"));

    await expect(scheduleRestNotification(baseInput)).resolves.toEqual(expect.any(String));
    expect(scheduleCalls()).toHaveLength(2);
  });

  // S1: "+30 s" and "Saltar" open the app; identifiers avoid ':' and '-'.
  it("registers the rest category with +30 s and Saltar actions that open the app, in the current language", async () => {
    await scheduleRestNotification(baseInput);

    expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith(REST_CATEGORY_ID, [
      {
        identifier: REST_ACTION_ADD_ID,
        buttonTitle: "+30 s",
        options: { opensAppToForeground: true },
      },
      {
        identifier: REST_ACTION_SKIP_ID,
        buttonTitle: "Saltar",
        options: { opensAppToForeground: true },
      },
    ]);
    for (const id of [REST_CATEGORY_ID, REST_ACTION_ADD_ID, REST_ACTION_SKIP_ID]) {
      expect(id).not.toMatch(/[:-]/);
    }

    await scheduleRestNotification({ ...baseInput, addLabel: "+30 s", skipLabel: "Skip" });
    expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledTimes(2);
    expect(Notifications.setNotificationCategoryAsync).toHaveBeenLastCalledWith(
      REST_CATEGORY_ID,
      expect.arrayContaining([expect.objectContaining({ buttonTitle: "Skip" })])
    );
  });

  it("shows a sticky 'resting until' notification now and schedules the end one with the same identifier on Android", async () => {
    const id = await scheduleRestNotification({ ...baseInput, seconds: 0.4 });

    const [ongoing, end] = scheduleCalls();
    expect(id).toBe(end.identifier);
    // Same tag on Android: the end notification replaces the ongoing one even with the app asleep.
    expect(ongoing.identifier).toBe(end.identifier);
    expect(ongoing).toEqual({
      identifier: expect.any(String),
      content: {
        title: baseInput.ongoingTitle,
        body: baseInput.ongoingBody,
        subtitle: baseInput.subtitle,
        sound: false,
        sticky: true,
        autoDismiss: false,
        color: baseInput.color,
        categoryIdentifier: REST_CATEGORY_ID,
        priority: Notifications.AndroidNotificationPriority.LOW,
        data: { restTimer: "ongoing" },
      },
      trigger: { channelId: REST_ONGOING_CHANNEL_ID },
    });
    expect(end).toEqual({
      identifier: expect.any(String),
      content: {
        title: baseInput.title,
        body: baseInput.body,
        subtitle: baseInput.subtitle,
        sound: "default",
        color: baseInput.color,
        categoryIdentifier: REST_CATEGORY_ID,
        priority: Notifications.AndroidNotificationPriority.HIGH,
        vibrate: VIBRATION,
        data: { restTimer: "complete" },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        channelId: REST_CHANNEL_ID,
        seconds: 1,
        repeats: false,
      },
    });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it("leaves out the subtitle when there is no next set and the color when none is given", async () => {
    await scheduleRestNotification({ ...baseInput, subtitle: null, color: undefined });

    for (const request of scheduleCalls()) {
      expect(request.content).not.toHaveProperty("subtitle");
      expect(request.content).not.toHaveProperty("color");
    }
  });

  it("uses a separate identifier for the ongoing notification on iOS", async () => {
    setOS("ios");
    const id = await scheduleRestNotification(baseInput);

    const [ongoing, end] = scheduleCalls();
    expect(end.identifier).toBe(id);
    expect(ongoing.identifier).toBe(`${id}.ongoing`);
    expect(Notifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  });

  it("gives every rest its own identifier", async () => {
    const first = await scheduleRestNotification(baseInput);
    const second = await scheduleRestNotification(baseInput);

    expect(first).not.toBe(second);
  });

  it("still schedules the end notification when the ongoing one or the category fails", async () => {
    (Notifications.setNotificationCategoryAsync as jest.Mock).mockRejectedValueOnce(new Error("no"));
    (Notifications.scheduleNotificationAsync as jest.Mock).mockRejectedValueOnce(new Error("no"));

    await expect(scheduleRestNotification(baseInput)).resolves.toEqual(expect.any(String));
    expect(scheduleCalls()).toHaveLength(2);
    expect(scheduleCalls()[1].content.title).toBe(baseInput.title);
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

  it("cancels the end notification and dismisses the ongoing one, safely, skipping null or web", async () => {
    await cancelRestNotification(null);
    setOS("web");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();

    setOS("android");
    await cancelRestNotification("notif-123");
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("notif-123");
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("notif-123");

    setOS("ios");
    await cancelRestNotification("notif-9");
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("notif-9.ongoing");

    (Notifications.cancelScheduledNotificationAsync as jest.Mock).mockRejectedValue(new Error("gone"));
    (Notifications.dismissNotificationAsync as jest.Mock).mockRejectedValue(new Error("gone"));
    await expect(cancelRestNotification("notif-123")).resolves.toBeUndefined();
  });

  it("clears the ongoing notification when the rest ends: nothing on Android (already replaced), the companion on iOS", async () => {
    await endRestOngoingNotification("notif-1");
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();

    setOS("web");
    await endRestOngoingNotification("notif-1");
    await endRestOngoingNotification(null);
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();

    setOS("ios");
    await endRestOngoingNotification(null);
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();
    await endRestOngoingNotification("notif-1");
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("notif-1.ongoing");

    (Notifications.dismissNotificationAsync as jest.Mock).mockRejectedValue(new Error("gone"));
    await expect(endRestOngoingNotification("notif-1")).resolves.toBeUndefined();
  });

  describe("action listener", () => {
    const respond = (actionIdentifier: string, identifier = "notif-1") => {
      const listener = (Notifications.addNotificationResponseReceivedListener as jest.Mock).mock
        .calls[0][0];
      listener({ actionIdentifier, notification: { request: { identifier } } });
    };

    it("applies +30 s and Saltar, dismisses that notification, and ignores a tap on the body", () => {
      const remove = jest.fn();
      (Notifications.addNotificationResponseReceivedListener as jest.Mock).mockReturnValue({ remove });
      const onAction = jest.fn();

      const unsubscribe = addRestActionListener(onAction);

      respond(REST_ACTION_ADD_ID);
      expect(onAction).toHaveBeenLastCalledWith("add");
      respond(REST_ACTION_SKIP_ID, "notif-2");
      expect(onAction).toHaveBeenLastCalledWith("skip");
      expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("notif-1");
      expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith("notif-2");

      respond(Notifications.DEFAULT_ACTION_IDENTIFIER, "notif-3");
      respond("somethingElse", "notif-4");
      expect(onAction).toHaveBeenCalledTimes(2);
      expect(Notifications.dismissNotificationAsync).toHaveBeenCalledTimes(2);

      unsubscribe();
      expect(remove).toHaveBeenCalledTimes(1);
    });

    it("keeps working when dismissing the notification fails", () => {
      (Notifications.dismissNotificationAsync as jest.Mock).mockRejectedValue(new Error("gone"));
      const onAction = jest.fn();
      addRestActionListener(onAction);

      expect(() => respond(REST_ACTION_ADD_ID)).not.toThrow();
      expect(onAction).toHaveBeenCalledWith("add");
    });

    it("does nothing on web or when the native module fails", () => {
      setOS("web");
      const unsubscribeWeb = addRestActionListener(jest.fn());
      expect(Notifications.addNotificationResponseReceivedListener).not.toHaveBeenCalled();
      expect(() => unsubscribeWeb()).not.toThrow();

      setOS("android");
      (Notifications.addNotificationResponseReceivedListener as jest.Mock).mockImplementation(() => {
        throw new Error("no module");
      });
      const unsubscribe = addRestActionListener(jest.fn());
      expect(() => unsubscribe()).not.toThrow();
    });
  });

  describe("formatRestEndTime", () => {
    const at = new Date(2026, 11, 13, 14, 32, 10).getTime();

    it("follows the phone's 12/24-hour setting", () => {
      (Localization.getCalendars as jest.Mock).mockReturnValue([{ uses24hourClock: true }]);
      expect(formatRestEndTime(at, "en-US")).toBe("14:32");

      (Localization.getCalendars as jest.Mock).mockReturnValue([{ uses24hourClock: false }]);
      expect(formatRestEndTime(at, "es-ES")).toMatch(/^2:32\s?p\.?\s?m\.?$/i);
      expect(formatRestEndTime(at, "en-US")).toMatch(/^2:32\sPM$/);
    });

    it("falls back to the locale's own format", () => {
      expect(formatRestEndTime(at, "es-ES")).toBe("14:32");
      expect(formatRestEndTime(at, "en-US")).toMatch(/^2:32\sPM$/);

      (Localization.getCalendars as jest.Mock).mockReturnValue([]);
      expect(formatRestEndTime(at, "es-ES")).toBe("14:32");

      (Localization.getCalendars as jest.Mock).mockImplementation(() => {
        throw new Error("no module");
      });
      expect(formatRestEndTime(at, "es-ES")).toBe("14:32");
    });

    it("falls back to HH:mm when the locale can't be formatted", () => {
      expect(formatRestEndTime(new Date(2026, 0, 1, 7, 5).getTime(), "not a locale!!")).toBe(
        "07:05"
      );
    });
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
