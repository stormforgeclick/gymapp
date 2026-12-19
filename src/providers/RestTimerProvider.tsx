import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AppState, type AppStateStatus } from "react-native";

import { useActiveWorkout } from "@/hooks/api/workouts";
import { success } from "@/lib/haptics";
import { cancelRestNotification, scheduleRestNotification } from "@/lib/restNotifications";
import { adjustEndsAt, clampRestSeconds, computeRemainingSeconds } from "@/lib/restTimer";
import { useAuth } from "./AuthProvider";

/** Where the running rest is kept on the phone, so it survives closing the app. */
export const REST_TIMER_STORAGE_KEY = "gymbro.restTimer";

export type RestTimerStatus = "idle" | "resting" | "ready";

/** The set that follows the rest, shown as the rest-complete notification's subtitle. */
export type RestNextSet = {
  exercise: string;
  setNumber: number;
};

/** A rest: its workout, when it ends (wall clock), its length, the next set and its alert. */
export type RestTimerRecord = {
  workoutId: string | null;
  endsAt: number;
  totalSeconds: number;
  nextSet: RestNextSet | null;
  notificationId: string | null;
};

/** The texts and color of the end alert, in the user's language (built by `useRestTimer`). */
export type RestAlert = {
  title: string;
  body: string;
  channelName: string;
  subtitle: string | null;
  color?: string;
};

type RestState = {
  status: RestTimerStatus;
  /** null while idle; while ready it keeps the workout and length of the rest that ended. */
  timer: RestTimerRecord | null;
};

export type RestTimerContextValue = RestState & {
  remainingSeconds: number;
  start: (input: {
    workoutId: string | null;
    seconds: number;
    nextSet: RestNextSet | null;
    alert: RestAlert;
  }) => void;
  adjust: (deltaSeconds: number, alert: RestAlert) => void;
  /** Stops the rest and cancels its end alert. */
  skip: () => void;
  acknowledge: () => void;
  /** Listens for a rest reaching zero (once per rest); returns the unsubscribe. */
  subscribeComplete: (listener: (workoutId: string | null) => void) => () => void;
};

const TICK_INTERVAL_MS = 250;
const IDLE: RestState = { status: "idle", timer: null };

const RestTimerContext = createContext<RestTimerContextValue | null>(null);

/** The rest timer, or null outside `RestTimerProvider` (e.g. a screen drawn by the error boundary). */
export const useRestTimerContext = () => useContext(RestTimerContext);

function parseStored(raw: string | null): RestTimerRecord | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw);
    if (typeof value?.endsAt !== "number" || typeof value?.totalSeconds !== "number") {
      return null;
    }
    const next = value.nextSet;
    return {
      workoutId: typeof value.workoutId === "string" ? value.workoutId : null,
      endsAt: value.endsAt,
      totalSeconds: value.totalSeconds,
      nextSet:
        typeof next?.exercise === "string" && typeof next?.setNumber === "number"
          ? { exercise: next.exercise, setNumber: next.setNumber }
          : null,
      notificationId: typeof value.notificationId === "string" ? value.notificationId : null,
    };
  } catch {
    // Unreadable saved value: no rest to restore.
    return null;
  }
}

/** Clears the rest once its workout is no longer the active one (finished, discarded, replaced). */
function ActiveWorkoutWatch({
  workoutId,
  onGone,
}: {
  workoutId: string;
  onGone: () => void;
}) {
  const { data, isSuccess, fetchStatus } = useActiveWorkout();
  // Only an answer that is not being read again counts; offline the last one stays.
  const activeId = isSuccess && fetchStatus === "idle" ? (data?.id ?? null) : undefined;

  useEffect(() => {
    if (activeId !== undefined && activeId !== workoutId) onGone();
  }, [activeId, workoutId, onGone]);

  return null;
}

/** Clears the rest as soon as it is mounted (the session ended). */
function ClearOnMount({ onClear }: { onClear: () => void }) {
  useEffect(() => {
    onClear();
  }, [onClear]);

  return null;
}

/**
 * The rest between sets, above the navigator so it outlives the workout screen. It counts
 * from the wall clock (`endsAt`) and is kept on the phone (`REST_TIMER_STORAGE_KEY`), so
 * leaving the screen, switching tabs or closing the app keeps it; a rest that ended while the
 * app was closed is simply over (its alert already rang). Leaving never cancels the end alert;
 * skipping does, and so do finishing, discarding or replacing the workout, and logging out.
 * Reaching zero plays the haptic once and leaves the alert to ring. Notifications are best
 * effort (`src/lib/restNotifications.ts`).
 */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const { session, isLoading: authLoading } = useAuth();
  const userId = session?.user.id ?? null;

  const [state, setState] = useState<RestState>(IDLE);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loaded, setLoaded] = useState(false);

  // The latest state, for actions that run between renders.
  const stateRef = useRef<RestState>(IDLE);
  const scheduleSeqRef = useRef(0);
  const listenersRef = useRef(new Set<(workoutId: string | null) => void>());

  const commit = useCallback((next: RestState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  /** Cancels the scheduled end alert, and any still being scheduled. */
  const cancelAlert = useCallback(() => {
    scheduleSeqRef.current += 1;
    const id = stateRef.current.timer?.notificationId ?? null;
    if (id) void cancelRestNotification(id);
  }, []);

  const scheduleAlert = useCallback(
    (seconds: number, alert: RestAlert) => {
      const seq = scheduleSeqRef.current;
      const request = Promise.resolve().then(() =>
        scheduleRestNotification({ seconds, ...alert })
      );
      void request
        .catch(() => null)
        .then((id) => {
          if (!id) return;
          const current = stateRef.current;
          if (seq !== scheduleSeqRef.current || current.status !== "resting" || !current.timer) {
            void cancelRestNotification(id);
            return;
          }
          commit({ ...current, timer: { ...current.timer, notificationId: id } });
        });
    },
    [commit]
  );

  const finishCountdown = useCallback(() => {
    scheduleSeqRef.current += 1;
    const timer = stateRef.current.timer;
    // The alert has fired (or is about to): nothing to cancel.
    commit({ status: "ready", timer: timer ? { ...timer, notificationId: null } : null });
    setRemainingSeconds(0);
    success();
    const workoutId = timer?.workoutId ?? null;
    listenersRef.current.forEach((listener) => listener(workoutId));
  }, [commit]);

  const syncRemaining = useCallback(() => {
    const { status, timer } = stateRef.current;
    if (status !== "resting" || !timer) return;
    const next = computeRemainingSeconds(timer.endsAt, Date.now());
    if (next <= 0) finishCountdown();
    else setRemainingSeconds(next);
  }, [finishCountdown]);

  useEffect(() => {
    if (state.status !== "resting") return;

    const interval = setInterval(syncRemaining, TICK_INTERVAL_MS);
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active") syncRemaining();
    });

    return () => {
      clearInterval(interval);
      sub.remove();
    };
  }, [state.status, syncRemaining]);

  // The rest kept on the phone. One that already ended is over: no countdown, no haptic.
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(REST_TIMER_STORAGE_KEY)
      .then((raw) => {
        const stored = parseStored(raw);
        if (!alive || !stored || stateRef.current.status !== "idle") return;
        const remaining = computeRemainingSeconds(stored.endsAt, Date.now());
        if (remaining <= 0) return;
        commit({ status: "resting", timer: stored });
        setRemainingSeconds(remaining);
      })
      // Best effort: without the saved rest the timer starts idle.
      .catch(() => {})
      .finally(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [commit]);

  // Only a running rest is kept; anything else removes it.
  useEffect(() => {
    if (!loaded) return;
    const write =
      state.status === "resting" && state.timer
        ? AsyncStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify(state.timer))
        : AsyncStorage.removeItem(REST_TIMER_STORAGE_KEY);
    // Best effort: the rest still runs for this session if saving fails.
    write.catch(() => {});
  }, [state, loaded]);

  const start = useCallback<RestTimerContextValue["start"]>(
    ({ workoutId, seconds, nextSet, alert }) => {
      const duration = clampRestSeconds(seconds);
      cancelAlert();
      commit({
        status: "resting",
        timer: {
          workoutId,
          endsAt: Date.now() + duration * 1000,
          totalSeconds: duration,
          nextSet,
          notificationId: null,
        },
      });
      setRemainingSeconds(duration);
      scheduleAlert(duration, alert);
    },
    [cancelAlert, commit, scheduleAlert]
  );

  const adjust = useCallback<RestTimerContextValue["adjust"]>(
    (deltaSeconds, alert) => {
      const { status, timer } = stateRef.current;
      if (status !== "resting" || !timer) return;
      const now = Date.now();
      const nextEndsAt = adjustEndsAt(timer.endsAt, deltaSeconds, now);
      const nextRemaining = computeRemainingSeconds(nextEndsAt, now);

      cancelAlert();
      if (nextRemaining <= 0) {
        finishCountdown();
        return;
      }

      commit({
        status: "resting",
        timer: {
          ...timer,
          endsAt: nextEndsAt,
          totalSeconds: Math.max(timer.totalSeconds, nextRemaining),
          notificationId: null,
        },
      });
      setRemainingSeconds(nextRemaining);
      scheduleAlert(nextRemaining, alert);
    },
    [cancelAlert, commit, finishCountdown, scheduleAlert]
  );

  const skip = useCallback(() => {
    cancelAlert();
    commit(IDLE);
    setRemainingSeconds(0);
  }, [cancelAlert, commit]);

  const acknowledge = useCallback(() => {
    if (stateRef.current.status !== "ready") return;
    commit(IDLE);
    setRemainingSeconds(0);
  }, [commit]);

  const subscribeComplete = useCallback<RestTimerContextValue["subscribeComplete"]>(
    (listener) => {
      listenersRef.current.add(listener);
      return () => {
        listenersRef.current.delete(listener);
      };
    },
    []
  );

  const value = useMemo<RestTimerContextValue>(
    () => ({
      ...state,
      remainingSeconds,
      start,
      adjust,
      skip,
      acknowledge,
      subscribeComplete,
    }),
    [state, remainingSeconds, start, adjust, skip, acknowledge, subscribeComplete]
  );

  const watchedWorkoutId = userId ? (state.timer?.workoutId ?? null) : null;
  const signedOut = !authLoading && !userId;

  return (
    <RestTimerContext.Provider value={value}>
      {/* Logging out (or a session that ended) clears the rest and its alert. */}
      {signedOut && state.status !== "idle" && <ClearOnMount onClear={skip} />}
      {watchedWorkoutId && (
        <ActiveWorkoutWatch workoutId={watchedWorkoutId} onGone={skip} />
      )}
      {children}
    </RestTimerContext.Provider>
  );
}
