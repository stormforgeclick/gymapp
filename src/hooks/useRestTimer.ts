import { useCallback, useEffect, useRef } from "react";

import { useMyProfile } from "@/hooks/api/profile";
import { useT } from "@/i18n";
import {
  DEFAULT_REST_TIMER_SECONDS,
  clampRestSeconds,
  formatRestTime,
} from "@/lib/restTimer";
import {
  useRestTimerContext,
  type RestAlert,
  type RestNextSet,
  type RestTimerStatus,
} from "@/providers/RestTimerProvider";

export type { RestNextSet, RestTimerStatus } from "@/providers/RestTimerProvider";

export type UseRestTimerOptions = {
  /** The workout whose rest this is; another workout's rest reads as idle. */
  workoutId?: string;
  /** Overrides the user's profile default rest duration (clamped to 15..600s). */
  defaultSeconds?: number;
  notificationTitle?: string;
  notificationBody?: string;
  channelName?: string;
  /** Accent color of the rest-complete notification (Android). */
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

/**
 * Reads and drives the rest between sets of a workout. The countdown itself lives in
 * `RestTimerProvider` (above the navigator), so it keeps running, and its end alert stays
 * scheduled, when the screen using this hook goes away or the app is closed.
 *
 * Uses wall-clock timestamps (`endsAt`) so backgrounding or locking the phone
 * keeps the remaining time accurate, and schedules an OS notification with
 * sound/vibration (with the next set) so the user is alerted outside the app as well.
 * Nothing is shown when the rest starts. Notifications are best effort: they never stop
 * the timer.
 */
export function useRestTimer(options?: UseRestTimerOptions): UseRestTimerResult {
  const context = useRestTimerContext();
  if (!context) throw new Error("useRestTimer must be used inside RestTimerProvider");
  const { data: profile } = useMyProfile();
  const { t } = useT();

  const workoutId = options?.workoutId ?? null;
  const resolvedDefaultSeconds = clampRestSeconds(
    options?.defaultSeconds ?? profile?.rest_timer_seconds ?? DEFAULT_REST_TIMER_SECONDS
  );
  const notificationTitle =
    options?.notificationTitle ?? t("workout.rest.notificationTitle");
  const notificationBody =
    options?.notificationBody ?? t("workout.rest.notificationBody");
  const channelName = options?.channelName ?? t("workout.rest.channelName");
  const notificationColor = options?.notificationColor;

  const timer = context.timer?.workoutId === workoutId ? context.timer : null;
  const status: RestTimerStatus = timer ? context.status : "idle";
  const remainingSeconds = status === "resting" ? context.remainingSeconds : 0;
  const totalSeconds = timer?.totalSeconds ?? resolvedDefaultSeconds;

  const onCompleteRef = useRef(options?.onComplete);
  useEffect(() => {
    onCompleteRef.current = options?.onComplete;
  }, [options?.onComplete]);

  const { subscribeComplete } = context;
  useEffect(
    () =>
      subscribeComplete((completed) => {
        if (completed === workoutId) onCompleteRef.current?.();
      }),
    [subscribeComplete, workoutId]
  );

  const alertFor = useCallback(
    (next: RestNextSet | null): RestAlert => ({
      title: notificationTitle,
      body: notificationBody,
      channelName,
      subtitle: next
        ? t("workout.rest.nextUp", { exercise: next.exercise, n: next.setNumber })
        : null,
      color: notificationColor,
    }),
    [channelName, notificationBody, notificationColor, notificationTitle, t]
  );

  const { start: startRest, adjust: adjustRest, skip: skipRest, acknowledge: ack } = context;
  const nextSet = timer?.nextSet ?? null;
  const mine = timer !== null;

  const start = useCallback(
    (seconds?: number, next?: RestNextSet | null) => {
      startRest({
        workoutId,
        seconds: seconds ?? resolvedDefaultSeconds,
        nextSet: next ?? null,
        alert: alertFor(next ?? null),
      });
    },
    [alertFor, resolvedDefaultSeconds, startRest, workoutId]
  );

  const adjust = useCallback(
    (deltaSeconds: number) => {
      if (status !== "resting") return;
      adjustRest(deltaSeconds, alertFor(nextSet));
    },
    [adjustRest, alertFor, nextSet, status]
  );

  // Another workout's rest is left alone (the provider clears it if that workout is gone).
  const skip = useCallback(() => {
    if (mine) skipRest();
  }, [mine, skipRest]);

  const acknowledge = useCallback(() => {
    if (status === "ready") ack();
  }, [ack, status]);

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
    reset: skip,
  };
}
