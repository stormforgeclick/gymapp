import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { useMyProfile } from "@/hooks/api/profile";
import { useT } from "@/i18n";
import { success } from "@/lib/haptics";
import {
  addRestActionListener,
  cancelRestNotification,
  endRestOngoingNotification,
  formatRestEndTime,
  scheduleRestNotification,
} from "@/lib/restNotifications";
import {
  DEFAULT_REST_TIMER_SECONDS,
  adjustEndsAt,
  clampRestSeconds,
  computeRemainingSeconds,
  formatRestTime,
} from "@/lib/restTimer";

export type RestTimerStatus = "idle" | "resting" | "ready";

/** The set that follows the rest, shown as the notifications' subtitle. */
export type RestNextSet = {
  exercise: string;
  setNumber: number;
};

export type UseRestTimerOptions = {
  /** Overrides the user's profile default rest duration (clamped to 15..600s). */
  defaultSeconds?: number;
  notificationTitle?: string;
  notificationBody?: string;
  channelName?: string;
  /** Accent color of the notifications (Android). */
  notificationColor?: string;
  /** Called once when the countdown reaches zero. */
  onComplete?: () => void;
};

export type UseRestTimerResult = {
  status: RestTimerStatus;
  defaultSeconds: number;
  totalSeconds: number;
  remainingSeconds: number;
  formatted: string;
  /** Starts resting; `next` is the set that follows, when known. */
  start: (seconds?: number, next?: RestNextSet | null) => void;
  adjust: (deltaSeconds: number) => void;
  skip: () => void;
  acknowledge: () => void;
  reset: () => void;
};

const TICK_INTERVAL_MS = 250;
/** What the notification's "+30 s" button adds. */
const NOTIFICATION_ADD_SECONDS = 30;

/**
 * Reusable countdown hook for rest periods between sets.
 *
 * Uses wall-clock timestamps (`endsAt`) so backgrounding or locking the phone
 * keeps the remaining time accurate, and schedules an OS notification with
 * sound/vibration so the user is alerted outside the app as well. While resting, an
 * ongoing notification shows the end time and the next set; its "+30 s" and "Skip"
 * buttons act on this timer. Notifications are best effort: they never stop the timer.
 */
export function useRestTimer(options?: UseRestTimerOptions): UseRestTimerResult {
  const { data: profile } = useMyProfile();
  const { t, dateLocale } = useT();

  const resolvedDefaultSeconds = clampRestSeconds(
    options?.defaultSeconds ?? profile?.rest_timer_seconds ?? DEFAULT_REST_TIMER_SECONDS
  );
  const notificationTitle =
    options?.notificationTitle ?? t("workout.rest.notificationTitle");
  const notificationBody =
    options?.notificationBody ?? t("workout.rest.notificationBody");
  const channelName = options?.channelName ?? t("workout.rest.channelName");
  const notificationColor = options?.notificationColor;

  const [status, setStatus] = useState<RestTimerStatus>("idle");
  const [totalSeconds, setTotalSeconds] = useState(resolvedDefaultSeconds);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const endsAtRef = useRef<number | null>(null);
  const nextSetRef = useRef<RestNextSet | null>(null);
  const notificationIdRef = useRef<string | null>(null);
  const scheduleSeqRef = useRef(0);
  const onCompleteRef = useRef(options?.onComplete);
  useEffect(() => {
    onCompleteRef.current = options?.onComplete;
  }, [options?.onComplete]);

  const cancelPendingNotification = useCallback(() => {
    scheduleSeqRef.current += 1;
    const id = notificationIdRef.current;
    notificationIdRef.current = null;
    if (id) void cancelRestNotification(id);
  }, []);

  const scheduleFor = useCallback(
    (seconds: number) => {
      cancelPendingNotification();
      const seq = scheduleSeqRef.current;
      const endsAt = endsAtRef.current ?? Date.now() + seconds * 1000;
      const next = nextSetRef.current;
      const request = Promise.resolve().then(() =>
        scheduleRestNotification({
          seconds,
          title: notificationTitle,
          body: notificationBody,
          channelName,
          ongoingTitle: t("workout.rest.ongoingTitle", {
            time: formatRestEndTime(endsAt, dateLocale),
          }),
          ongoingBody: t("workout.rest.ongoingBody"),
          ongoingChannelName: t("workout.rest.ongoingChannelName"),
          subtitle: next
            ? t("workout.rest.nextUp", { exercise: next.exercise, n: next.setNumber })
            : null,
          addLabel: t("workout.rest.actionAdd30"),
          skipLabel: t("workout.rest.actionSkip"),
          color: notificationColor,
        })
      );
      void request
        .catch(() => null)
        .then((id) => {
          if (!id) return;
          if (seq !== scheduleSeqRef.current) {
            void cancelRestNotification(id);
            return;
          }
          notificationIdRef.current = id;
        });
    },
    [
      cancelPendingNotification,
      channelName,
      dateLocale,
      notificationBody,
      notificationColor,
      notificationTitle,
      t,
    ]
  );

  const finishCountdown = useCallback(() => {
    scheduleSeqRef.current += 1;
    endsAtRef.current = null;
    // The alert stays; only the ongoing "resting until…" notification goes.
    const id = notificationIdRef.current;
    notificationIdRef.current = null;
    if (id) void endRestOngoingNotification(id);
    setRemainingSeconds(0);
    setStatus("ready");
    success();
    onCompleteRef.current?.();
  }, []);

  const syncRemaining = useCallback(() => {
    const endsAt = endsAtRef.current;
    if (endsAt === null) return;
    const next = computeRemainingSeconds(endsAt, Date.now());
    if (next <= 0) {
      finishCountdown();
    } else {
      setRemainingSeconds(next);
    }
  }, [finishCountdown]);

  useEffect(() => {
    if (status !== "resting") return;

    const timer = setInterval(syncRemaining, TICK_INTERVAL_MS);
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active") syncRemaining();
    });

    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [status, syncRemaining]);

  useEffect(() => {
    return () => {
      cancelPendingNotification();
    };
  }, [cancelPendingNotification]);

  const start = useCallback(
    (seconds?: number, next?: RestNextSet | null) => {
      const duration = clampRestSeconds(seconds ?? resolvedDefaultSeconds);
      endsAtRef.current = Date.now() + duration * 1000;
      nextSetRef.current = next ?? null;
      setTotalSeconds(duration);
      setRemainingSeconds(duration);
      setStatus("resting");
      scheduleFor(duration);
    },
    [resolvedDefaultSeconds, scheduleFor]
  );

  const adjust = useCallback(
    (deltaSeconds: number) => {
      if (status !== "resting" || endsAtRef.current === null) return;
      const now = Date.now();
      const nextEndsAt = adjustEndsAt(endsAtRef.current, deltaSeconds, now);
      const nextRemaining = computeRemainingSeconds(nextEndsAt, now);

      if (nextRemaining <= 0) {
        cancelPendingNotification();
        finishCountdown();
        return;
      }

      endsAtRef.current = nextEndsAt;
      setRemainingSeconds(nextRemaining);
      setTotalSeconds((prev) => Math.max(prev, nextRemaining));
      scheduleFor(nextRemaining);
    },
    [cancelPendingNotification, finishCountdown, scheduleFor, status]
  );

  const skip = useCallback(() => {
    cancelPendingNotification();
    endsAtRef.current = null;
    setRemainingSeconds(0);
    setStatus("idle");
  }, [cancelPendingNotification]);

  const acknowledge = useCallback(() => {
    if (status !== "ready") return;
    setRemainingSeconds(0);
    setStatus("idle");
  }, [status]);

  const reset = skip;

  // "+30 s" / "Skip" pressed on a rest notification (they bring the app to the front).
  const actionsRef = useRef({ adjust, skip });
  useEffect(() => {
    actionsRef.current = { adjust, skip };
  }, [adjust, skip]);
  useEffect(
    () =>
      addRestActionListener((action) => {
        if (action === "add") actionsRef.current.adjust(NOTIFICATION_ADD_SECONDS);
        else actionsRef.current.skip();
      }),
    []
  );

  return {
    status,
    defaultSeconds: resolvedDefaultSeconds,
    totalSeconds,
    remainingSeconds,
    formatted: formatRestTime(remainingSeconds),
    start,
    adjust,
    skip,
    acknowledge,
    reset,
  };
}
