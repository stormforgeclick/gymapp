import AsyncStorage from "@react-native-async-storage/async-storage";
import { onlineManager, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { publishSplitUpdate } from "@/hooks/api/activity/queries";
import { isTransientError } from "@/lib/errors";
import { reportError } from "@/lib/report";
import {
  afterFinish,
  editSessionsKey,
  onRoutineEdit,
  parseSessions,
  recordChange,
  routineOfExercise,
  serializeSessions,
  sessionsToFinish,
  splitOfRoutine,
  type EditSessions,
  type RoutineEdit,
} from "@/lib/splitEditing";
import { useAuth } from "./AuthProvider";

type SplitEditingValue = {
  /** Finishes, quietly, the sessions idle for 30 minutes (and any left waiting to). */
  finishIdle: () => void;
};

const SplitEditingContext = createContext<SplitEditingValue>({
  finishIdle: () => {},
});

/**
 * Editing sessions (see `src/lib/splitEditing.ts`). Every change saved to a
 * routine (the data hooks call `reportRoutineEdit`) opens or feeds the editing
 * session of its split, kept on the phone per user. There is no manual finish:
 * a session idle for 30 minutes is published quietly (publish_split_update)
 * when the app opens or becomes active, when the routines screen is focused
 * (`finishIdle`) or when the connection returns. Offline it waits.
 */
export function SplitEditingProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id;
  const queryClient = useQueryClient();

  const sessionsRef = useRef<EditSessions>({});
  const userRef = useRef(userId);
  // Changes saved before the phone's copy is read wait for it, so none is lost.
  const loaded = useRef<Promise<void>>(Promise.resolve());
  // The splits on their way: never published twice at once.
  const finishingRef = useRef(new Set<string>());

  const update = useCallback((change: (current: EditSessions) => EditSessions) => {
    const next = change(sessionsRef.current);
    if (next === sessionsRef.current) return;
    sessionsRef.current = next;
    const user = userRef.current;
    if (user) {
      AsyncStorage.setItem(editSessionsKey(user), serializeSessions(next)).catch((error) =>
        reportError(error, { source: "storage" })
      );
    }
  }, []);

  /** Publishes the split's session, quietly. */
  const publish = useCallback(
    async (splitId: string) => {
      const sent = sessionsRef.current[splitId];
      // Offline it waits: the connection coming back finishes it.
      if (!sent || finishingRef.current.has(splitId) || !onlineManager.isOnline()) return;

      finishingRef.current.add(splitId);
      try {
        await publishSplitUpdate(splitId, sent.routineIds);
        update((current) => afterFinish(current, sent));
      } catch (error) {
        // Lost on the way: it stays open, to finish at the next chance.
        if (!isTransientError(error)) {
          // Refused (the split is gone or no longer the user's): nobody can be told.
          update((current) => afterFinish(current, sent));
          reportError(error, { source: "mutation" });
        }
      } finally {
        finishingRef.current.delete(splitId);
      }
    },
    [update]
  );

  const finishIdle = useCallback(() => {
    for (const due of sessionsToFinish(sessionsRef.current, Date.now())) {
      void publish(due.splitId);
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

  const value = useMemo<SplitEditingValue>(() => ({ finishIdle }), [finishIdle]);

  return <SplitEditingContext.Provider value={value}>{children}</SplitEditingContext.Provider>;
}

export const useSplitEditing = () => useContext(SplitEditingContext);
