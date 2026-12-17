import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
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
import { AppState } from "react-native";

import { publishSplitUpdate } from "@/hooks/api/activity/queries";
import type { Split } from "@/hooks/api/splits/queries";
import { useT } from "@/i18n";
import { isTransientError } from "@/lib/errors";
import { reportError } from "@/lib/report";
import {
  afterFinish,
  editSessionsKey,
  finishOutcome,
  onRoutineEdit,
  parseSessions,
  recordChange,
  requestFinish,
  routineOfExercise,
  serializeSessions,
  sessionsToFinish,
  splitOfRoutine,
  type EditSession,
  type EditSessions,
  type RoutineEdit,
} from "@/lib/splitEditing";
import { useAuth } from "./AuthProvider";
import { useToast } from "./ToastProvider";

type SplitEditingValue = {
  /** The open editing sessions, the oldest first. */
  sessions: EditSession[];
  /** Finalizar: tells the gymbros who can see the split, and says how it went. */
  finish: (splitId: string) => Promise<void>;
  /** Finishes, quietly, the sessions idle for 30 minutes (and any waiting to). */
  finishIdle: () => void;
  isFinishing: (splitId: string) => boolean;
};

const SplitEditingContext = createContext<SplitEditingValue>({
  sessions: [],
  finish: async () => {},
  finishIdle: () => {},
  isFinishing: () => false,
});

/**
 * "Editando · Finalizar" (see `src/lib/splitEditing.ts`). Every change saved to a
 * routine (the data hooks call `reportRoutineEdit`) opens or feeds the editing
 * session of its split, kept on the phone per user. Finalizar publishes it
 * (publish_split_update) and says how many gymbros were told. A session idle
 * for 30 minutes is published quietly when the app becomes active, when the
 * routines screen is focused (`finishIdle`) or when the connection returns.
 * Offline, Finalizar keeps the session open and publishes it once back online.
 */
export function SplitEditingProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();
  const toast = useToast();
  const { t } = useT();

  // Whose they are: another user's never show, even before the effect below runs.
  const [shown, setShown] = useState<{ userId?: string; sessions: EditSessions }>({
    sessions: {},
  });
  const sessions = useMemo(
    () => (shown.userId === userId ? shown.sessions : {}),
    [shown, userId]
  );
  const sessionsRef = useRef<EditSessions>({});
  const userRef = useRef(userId);
  // Changes saved before the phone's copy is read wait for it, so none is lost.
  const loaded = useRef<Promise<void>>(Promise.resolve());
  const [finishing, setFinishing] = useState<ReadonlySet<string>>(new Set());
  const finishingRef = useRef(new Set<string>());

  const update = useCallback((change: (current: EditSessions) => EditSessions) => {
    const next = change(sessionsRef.current);
    if (next === sessionsRef.current) return;
    sessionsRef.current = next;
    const user = userRef.current;
    setShown({ userId: user, sessions: next });
    if (user) {
      AsyncStorage.setItem(editSessionsKey(user), serializeSessions(next)).catch((error) =>
        reportError(error, { source: "storage" })
      );
    }
  }, []);

  const setBusy = (splitId: string, busy: boolean) => {
    if (busy) finishingRef.current.add(splitId);
    else finishingRef.current.delete(splitId);
    setFinishing(new Set(finishingRef.current));
  };

  const splitName = useCallback(
    (splitId: string) =>
      queryClient.getQueryData<Split[]>(["splits"])?.find((split) => split.id === splitId),
    [queryClient]
  );

  /** Publishes the split's session. `announce`: Finalizar was pressed, so say how it went. */
  const publish = useCallback(
    async (splitId: string, announce: boolean) => {
      const sent = sessionsRef.current[splitId];
      if (!sent || finishingRef.current.has(splitId)) return;

      const waitForConnection = () => {
        if (!announce) return;
        update((current) => requestFinish(current, splitId));
        toast.show(t("splitEditing.queued"));
      };

      if (!onlineManager.isOnline()) {
        waitForConnection();
        return;
      }

      setBusy(splitId, true);
      try {
        const told = await publishSplitUpdate(splitId, sent.routineIds);
        update((current) => afterFinish(current, sent));
        if (announce) {
          const split = splitName(splitId);
          const name = split?.name ?? "";
          const outcome = finishOutcome(told, split?.privacy);
          toast.show(
            outcome === "told"
              ? t("splitEditing.told", { count: told, name })
              : outcome === "private"
                ? t("splitEditing.private")
                : t("splitEditing.nobody", { name })
          );
        }
      } catch (error) {
        if (isTransientError(error)) {
          waitForConnection();
        } else {
          // Refused (the split is gone or no longer the user's): nobody can be told.
          update((current) => afterFinish(current, sent));
          reportError(error, { source: "mutation" });
          if (announce) toast.show(t("splitEditing.error"), { tone: "error" });
        }
      } finally {
        setBusy(splitId, false);
      }
    },
    [splitName, t, toast, update]
  );

  const finishIdle = useCallback(() => {
    for (const due of sessionsToFinish(sessionsRef.current, Date.now())) {
      void publish(due.splitId, due.finishRequested);
    }
  }, [publish]);

  // The latest, for the listeners set up once below.
  const finishIdleRef = useRef(finishIdle);
  useEffect(() => {
    finishIdleRef.current = finishIdle;
  }, [finishIdle]);

  // Each user's sessions, read from the phone; then anything due is finished.
  useEffect(() => {
    userRef.current = userId;
    sessionsRef.current = {};
    if (!userId) {
      loaded.current = Promise.resolve();
      return;
    }
    let cancelled = false;
    loaded.current = AsyncStorage.getItem(editSessionsKey(userId))
      .then((raw) => {
        if (cancelled) return;
        sessionsRef.current = parseSessions(raw);
        setShown({ userId, sessions: sessionsRef.current });
        finishIdleRef.current();
      })
      .catch((error) => reportError(error, { source: "storage" }));
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Where a saved change happened, from what the caller knows and the cache.
  const placeEdit = useCallback(
    (edit: RoutineEdit) => {
      const routineId =
        "routineExerciseId" in edit
          ? routineOfExercise(
              queryClient.getQueriesData({ queryKey: ["routineExercises"] }),
              edit.routineExerciseId
            )
          : edit.routineId;
      const splitId =
        ("splitId" in edit ? edit.splitId : undefined) ??
        (routineId
          ? splitOfRoutine(
              queryClient.getQueriesData({ queryKey: ["routines"] }).map(([, data]) => data),
              routineId
            )
          : undefined);
      return splitId ? { splitId, routineId } : undefined;
    },
    [queryClient]
  );

  useEffect(
    () =>
      onRoutineEdit((edit) => {
        // Placed now: the lists may refresh (and lose an archived routine) later.
        const place = placeEdit(edit);
        if (!place) return;
        const now = Date.now();
        void loaded.current.then(() =>
          update((current) => recordChange(current, place.splitId, place.routineId, now))
        );
      }),
    [placeEdit, update]
  );

  useEffect(() => {
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") finishIdleRef.current();
    });
    const online = onlineManager.subscribe((isOnline) => {
      if (isOnline) finishIdleRef.current();
    });
    return () => {
      appState.remove();
      online();
    };
  }, []);

  const value = useMemo<SplitEditingValue>(
    () => ({
      sessions: Object.values(sessions).sort((a, b) => a.startedAt - b.startedAt),
      finish: (splitId) => publish(splitId, true),
      finishIdle,
      isFinishing: (splitId) => finishing.has(splitId),
    }),
    [sessions, publish, finishIdle, finishing]
  );

  return <SplitEditingContext.Provider value={value}>{children}</SplitEditingContext.Provider>;
}

export const useSplitEditing = () => useContext(SplitEditingContext);
