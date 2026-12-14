import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

export const REST_CHANNEL_ID = "rest-timer";

let configured = false;

/** Configures foreground presentation once so rest-complete alerts also play sound if needed. */
export function configureRestNotifications(): void {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/** Android 13+ requires a channel before requesting permissions or scheduling. */
async function ensureRestChannel(channelName: string): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
    name: channelName,
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
    vibrationPattern: [0, 250, 250, 250],
  });
}

/**
 * Whether rest-complete alerts can ring: `granted`, `askable` (the OS can still show its
 * prompt), `blocked` (only the system settings can enable them), or `unsupported` (web).
 */
export type RestAlertsPermission = "granted" | "askable" | "blocked" | "unsupported";

const toRestAlertsPermission = ({
  status,
  canAskAgain,
}: Notifications.NotificationPermissionsStatus): RestAlertsPermission => {
  if (status === "granted") return "granted";
  return canAskAgain ? "askable" : "blocked";
};

/** Reads the notification permission without prompting. */
export async function getRestAlertsPermission(): Promise<RestAlertsPermission> {
  if (Platform.OS === "web") return "unsupported";
  try {
    return toRestAlertsPermission(await Notifications.getPermissionsAsync());
  } catch {
    return "unsupported";
  }
}

/**
 * Turns rest alerts on: shows the OS prompt when it can still ask, otherwise opens the
 * system settings (the caller re-checks when the app returns to the foreground).
 */
export async function enableRestAlerts(channelName: string): Promise<RestAlertsPermission> {
  if (Platform.OS === "web") return "unsupported";
  try {
    const current = toRestAlertsPermission(await Notifications.getPermissionsAsync());
    if (current === "granted") return current;
    if (current === "askable") {
      await ensureRestChannel(channelName);
      return toRestAlertsPermission(await Notifications.requestPermissionsAsync());
    }
    await Linking.openSettings();
    return current;
  } catch {
    return "unsupported";
  }
}

export type ScheduleRestNotificationInput = {
  seconds: number;
  title: string;
  body: string;
  channelName: string;
};

/**
 * Schedules a local system notification with sound and vibration for when the rest
 * countdown ends (so it fires even if the screen locks or the user switches apps).
 * Returns the scheduled notification ID, or `null` when unavailable or not yet granted
 * (it never shows the permission prompt).
 */
export async function scheduleRestNotification({
  seconds,
  title,
  body,
  channelName,
}: ScheduleRestNotificationInput): Promise<string | null> {
  if (Platform.OS === "web" || seconds <= 0) return null;

  try {
    configureRestNotifications();

    await ensureRestChannel(channelName);

    // Never prompt here (mid-workout): the user grants alerts from Profile or the rest card.
    const current = await Notifications.getPermissionsAsync();
    if (current.status !== "granted") return null;

    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        channelId: REST_CHANNEL_ID,
        seconds: Math.max(1, Math.ceil(seconds)),
        repeats: false,
      },
    });
  } catch {
    return null;
  }
}

/** Cancels a previously scheduled rest notification (best effort). */
export async function cancelRestNotification(id: string | null): Promise<void> {
  if (!id || Platform.OS === "web") return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Best effort: the notification may have already fired or the module be unavailable.
  }
}
