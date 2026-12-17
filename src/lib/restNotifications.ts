import { getCalendars } from "expo-localization";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

/**
 * Android channel for the rest-complete alert. A channel's settings can't change once it
 * exists on the phone, so the stronger vibration and lock-screen visibility live in a new
 * channel; the old one is removed.
 */
export const REST_CHANNEL_ID = "rest-timer-v2";
export const LEGACY_REST_CHANNEL_ID = "rest-timer";
/** Quiet channel for the ongoing "resting until…" notification: no sound, no vibration. */
export const REST_ONGOING_CHANNEL_ID = "rest-ongoing";

/** Category with the "+30 s" and "Skip" buttons (identifiers must avoid ':' and '-'). */
export const REST_CATEGORY_ID = "restTimer";
export const REST_ACTION_ADD_ID = "restAdd30";
export const REST_ACTION_SKIP_ID = "restSkip";

const REST_VIBRATION = [0, 500, 250, 500, 250, 500];

type RestNotificationKind = "ongoing" | "complete";

let configured = false;

const isOngoing = (notification?: Notifications.Notification) =>
  notification?.request?.content?.data?.restTimer === "ongoing";

/**
 * Configures foreground presentation once: rest-complete alerts show and ring; the ongoing
 * rest only goes to the notification list, silently (the rest card is already on screen).
 */
export function configureRestNotifications(): void {
  if (configured) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const quiet = isOngoing(notification);
      return {
        shouldShowBanner: !quiet,
        shouldShowList: true,
        shouldPlaySound: !quiet,
        shouldSetBadge: false,
      };
    },
  });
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
  try {
    await Notifications.deleteNotificationChannelAsync(LEGACY_REST_CHANNEL_ID);
  } catch {
    // Best effort: the old channel only clutters the system settings.
  }
}

async function ensureOngoingChannel(channelName: string): Promise<void> {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(REST_ONGOING_CHANNEL_ID, {
    name: channelName,
    importance: Notifications.AndroidImportance.LOW,
    sound: null,
    enableVibrate: false,
    vibrationPattern: null,
    lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
  });
}

/** Registers the "+30 s" / "Skip" buttons (again each time, so their wording follows the language). */
async function ensureRestCategory(addLabel: string, skipLabel: string): Promise<void> {
  await Notifications.setNotificationCategoryAsync(REST_CATEGORY_ID, [
    {
      identifier: REST_ACTION_ADD_ID,
      buttonTitle: addLabel,
      options: { opensAppToForeground: true },
    },
    {
      identifier: REST_ACTION_SKIP_ID,
      buttonTitle: skipLabel,
      options: { opensAppToForeground: true },
    },
  ]);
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

/**
 * "Descansando hasta 14:32": the end time in the phone's locale, following its 12/24-hour
 * setting when the system reports one.
 */
export function formatRestEndTime(endsAtMs: number, locale: string): string {
  const date = new Date(endsAtMs);
  let uses24hourClock: boolean | null | undefined;
  try {
    uses24hourClock = getCalendars()[0]?.uses24hourClock;
  } catch {
    uses24hourClock = null;
  }
  try {
    return date.toLocaleTimeString(locale, {
      hour: "numeric",
      minute: "2-digit",
      ...(typeof uses24hourClock === "boolean" ? { hour12: !uses24hourClock } : {}),
    });
  } catch {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }
}

export type ScheduleRestNotificationInput = {
  seconds: number;
  /** Rest-complete notification. */
  title: string;
  body: string;
  channelName: string;
  /** Ongoing notification while resting ("Descansando hasta 14:32"). */
  ongoingTitle: string;
  ongoingBody: string;
  ongoingChannelName: string;
  /** The next set ("Siguiente: Press inclinado · serie 3"), or `null` when unknown. */
  subtitle: string | null;
  addLabel: string;
  skipLabel: string;
  /** Accent color (`#RRGGBB`), Android only. */
  color?: string;
};

let restSequence = 0;

/**
 * Android shows one notification per identifier, so the ongoing one shares the end one's:
 * when the rest ends the system replaces it, even if the app is asleep. iOS could drop a
 * pending request with the same identifier, so there it has its own.
 */
const ongoingIdentifier = (id: string) => (Platform.OS === "android" ? id : `${id}.ongoing`);

/**
 * While resting, shows an ongoing notification that can't be swiped away ("Descansando hasta
 * 14:32", Android) and schedules the rest-complete alert with sound and vibration (so it
 * fires even if the screen locks or the user switches apps). Both carry the next set and the
 * "+30 s" / "Skip" buttons. Returns the identifier to cancel them with, or `null` when
 * unavailable or not yet granted (it never shows the permission prompt).
 */
export async function scheduleRestNotification({
  seconds,
  title,
  body,
  channelName,
  ongoingTitle,
  ongoingBody,
  ongoingChannelName,
  subtitle,
  addLabel,
  skipLabel,
  color,
}: ScheduleRestNotificationInput): Promise<string | null> {
  if (Platform.OS === "web" || seconds <= 0) return null;

  try {
    configureRestNotifications();

    await ensureRestChannel(channelName);

    // Never prompt here (mid-workout): the user grants alerts from Profile or the rest card.
    const current = await Notifications.getPermissionsAsync();
    if (current.status !== "granted") return null;

    try {
      await ensureRestCategory(addLabel, skipLabel);
    } catch {
      // Best effort: without the buttons the notifications still work.
    }

    const shared = (kind: RestNotificationKind) => ({
      ...(subtitle ? { subtitle } : {}),
      ...(color ? { color } : {}),
      categoryIdentifier: REST_CATEGORY_ID,
      data: { restTimer: kind },
    });

    restSequence += 1;
    const identifier = `rest${Date.now()}n${restSequence}`;

    try {
      await ensureOngoingChannel(ongoingChannelName);
      await Notifications.scheduleNotificationAsync({
        identifier: ongoingIdentifier(identifier),
        content: {
          title: ongoingTitle,
          body: ongoingBody,
          sound: false,
          sticky: true,
          autoDismiss: false,
          priority: Notifications.AndroidNotificationPriority.LOW,
          ...shared("ongoing"),
        },
        // A channel and no time: shown right away.
        trigger: { channelId: REST_ONGOING_CHANNEL_ID },
      });
    } catch {
      // Best effort: the rest-complete alert matters more.
    }

    return await Notifications.scheduleNotificationAsync({
      identifier,
      content: {
        title,
        body,
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.HIGH,
        vibrate: REST_VIBRATION,
        ...shared("complete"),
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

async function dismiss(id: string): Promise<void> {
  try {
    await Notifications.dismissNotificationAsync(id);
  } catch {
    // Best effort: it may already be gone.
  }
}

/** Cancels a scheduled rest alert and removes its ongoing notification (best effort). */
export async function cancelRestNotification(id: string | null): Promise<void> {
  if (!id || Platform.OS === "web") return;
  try {
    await Notifications.cancelScheduledNotificationAsync(id);
  } catch {
    // Best effort: the notification may have already fired or the module be unavailable.
  }
  await dismiss(ongoingIdentifier(id));
}

/**
 * When the rest ends on its own, removes the ongoing notification and keeps the alert. On
 * Android there's nothing to do: the alert already took its place.
 */
export async function endRestOngoingNotification(id: string | null): Promise<void> {
  if (!id || Platform.OS === "web" || Platform.OS === "android") return;
  await dismiss(ongoingIdentifier(id));
}

export type RestAction = "add" | "skip";

const REST_ACTIONS: Record<string, RestAction> = {
  [REST_ACTION_ADD_ID]: "add",
  [REST_ACTION_SKIP_ID]: "skip",
};

/**
 * Calls `onAction` when "+30 s" or "Skip" is pressed on a rest notification, and removes that
 * notification. A tap on the notification itself only opens the app. Returns the unsubscribe.
 */
export function addRestActionListener(onAction: (action: RestAction) => void): () => void {
  if (Platform.OS === "web") return () => {};
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const action = REST_ACTIONS[response.actionIdentifier];
      if (!action) return;
      onAction(action);
      void dismiss(response.notification.request.identifier);
    });
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}
