import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

/**
 * Android channel for the rest-complete alert. A channel's settings can't change once it
 * exists on the phone, so the stronger vibration and lock-screen visibility live in a new
 * channel; the old one is removed.
 */
export const REST_CHANNEL_ID = "rest-timer-v2";
export const LEGACY_REST_CHANNEL_ID = "rest-timer";
/**
 * Quiet channel of the "resting until…" notification that an earlier version showed when the
 * rest started. That notification is gone; the channel is removed from phones that have it.
 */
export const LEGACY_ONGOING_CHANNEL_ID = "rest-ongoing";

const REST_VIBRATION = [0, 500, 250, 500, 250, 500];

let configured = false;

/** Configures foreground presentation once so rest-complete alerts also show and ring. */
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

async function deleteChannel(id: string): Promise<void> {
  try {
    await Notifications.deleteNotificationChannelAsync(id);
  } catch {
    // Best effort: an old channel only clutters the system settings.
  }
}

/** Android 13+ requires a channel before requesting permissions or scheduling. */
async function ensureRestChannel(channelName: string): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
    name: channelName,
    importance: Notifications.AndroidImportance.HIGH,
    sound: "default",
    enableVibrate: true,
    vibrationPattern: REST_VIBRATION,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
  await deleteChannel(LEGACY_REST_CHANNEL_ID);
  await deleteChannel(LEGACY_ONGOING_CHANNEL_ID);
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
  /** The next set ("Siguiente: Press inclinado · serie 3"), or `null` when unknown. */
  subtitle: string | null;
  /** Accent color (`#RRGGBB`), Android only. */
  color?: string;
};

let restSequence = 0;

/**
 * Schedules the rest-complete alert with sound and vibration, so it fires even if the screen
 * locks or the user switches apps; nothing is shown when the rest starts. It carries the next
 * set and the accent color. Returns the identifier to cancel it with, or `null` when
 * unavailable or not yet granted (it never shows the permission prompt).
 */
export async function scheduleRestNotification({
  seconds,
  title,
  body,
  channelName,
  subtitle,
  color,
}: ScheduleRestNotificationInput): Promise<string | null> {
  if (Platform.OS === "web" || seconds <= 0) return null;

  try {
    configureRestNotifications();

    await ensureRestChannel(channelName);

    // Never prompt here (mid-workout): the user grants alerts from Profile or the rest card.
    const current = await Notifications.getPermissionsAsync();
    if (current.status !== "granted") return null;

    restSequence += 1;
    return await Notifications.scheduleNotificationAsync({
      identifier: `rest${Date.now()}n${restSequence}`,
      content: {
        title,
        body,
        ...(subtitle ? { subtitle } : {}),
        ...(color ? { color } : {}),
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
        vibrate: REST_VIBRATION,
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

/** Cancels a scheduled rest alert (best effort). */
export async function cancelRestNotification(id: string | null): Promise<void> {
  if (!id || Platform.OS === "web") return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Best effort: the notification may have already fired or the module be unavailable.
  }
}
