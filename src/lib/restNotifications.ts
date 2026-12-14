import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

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

export type ScheduleRestNotificationInput = {
  seconds: number;
  title: string;
  body: string;
  channelName: string;
};

/**
 * Schedules a local system notification with sound and vibration for when the rest
 * countdown ends (so it fires even if the screen locks or the user switches apps).
 * Returns the scheduled notification ID, or `null` when unavailable or denied.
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

    if (Platform.OS === "android") {
      // Android 13+ requires creating at least one channel before requesting permissions.
      await Notifications.setNotificationChannelAsync(REST_CHANNEL_ID, {
        name: channelName,
        importance: Notifications.AndroidImportance.HIGH,
        sound: "default",
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const current = await Notifications.getPermissionsAsync();
    const status =
      current.status === "granted"
        ? current.status
        : (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return null;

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
