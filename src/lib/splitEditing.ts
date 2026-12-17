import { reportError } from "./report";

/**
 * "Editando · Finalizar" (see `SplitEditingProvider`). The first change saved to
 * a routine of a split opens an editing session for that split, kept on the
 * phone; Finalizar tells the owner's gymbros (publish_split_update). These are
 * the pure rules of a session, and the channel the data hooks use to say that
 * a change was saved.
 */

/** A session with no change for this long is finished on its own. */
export const AUTO_FINISH_AFTER_MS = 30 * 60 * 1000;

export type EditSession = {
  splitId: string;
  /** The routines that changed, in the order they first did. */
  routineIds: string[];
  startedAt: number;
  lastChangeAt: number;
  /** Finalizar was pressed but the gymbros could not be told yet (offline). */
  finishRequested: boolean;
};

/** Open sessions by split id. */
export type EditSessions = Record<string, EditSession>;

/** Where the sessions of a user are kept on the phone. */
export const editSessionsKey = (userId: string) => `gymbro.splitEditing.${userId}`;

/** The sessions after a change to `routineId` (or to the split itself) was saved. */
export function recordChange(
  sessions: EditSessions,
  splitId: string,
  routineId: string | undefined,
  now: number
): EditSessions {
  const current = sessions[splitId];
  const routineIds = current?.routineIds ?? [];
  return {
    ...sessions,
    [splitId]: {
      splitId,
      routineIds:
        routineId && !routineIds.includes(routineId) ? [...routineIds, routineId] : routineIds,
      startedAt: current?.startedAt ?? now,
      lastChangeAt: now,
      finishRequested: current?.finishRequested ?? false,
    },
  };
}

export const isIdle = (session: EditSession, now: number) =>
  now - session.lastChangeAt >= AUTO_FINISH_AFTER_MS;

/** The sessions to finish now: idle ones and those Finalizar was pressed for. */
export const sessionsToFinish = (sessions: EditSessions, now: number) =>
  Object.values(sessions).filter((session) => session.finishRequested || isIdle(session, now));

/** Finalizar could not tell anyone yet: finish once it can. */
export function requestFinish(sessions: EditSessions, splitId: string): EditSessions {
  const current = sessions[splitId];
  if (!current) return sessions;
  return { ...sessions, [splitId]: { ...current, finishRequested: true } };
}

/**
 * The sessions once `published` (the session as it was sent) was told. A change
 * saved meanwhile keeps the session open, so it is told too, later.
 */
export function afterFinish(sessions: EditSessions, published: EditSession): EditSessions {
  const current = sessions[published.splitId];
  if (!current) return sessions;
  const rest = { ...sessions };
  delete rest[published.splitId];
  if (current.lastChangeAt === published.lastChangeAt) return rest;
  return { ...rest, [published.splitId]: { ...current, finishRequested: false } };
}

const isSession = (value: unknown): value is Omit<EditSession, "finishRequested"> => {
  const session = value as Partial<EditSession> | null;
  return (
    typeof session === "object" &&
    session !== null &&
    typeof session.splitId === "string" &&
    Array.isArray(session.routineIds) &&
    session.routineIds.every((id) => typeof id === "string") &&
    typeof session.startedAt === "number" &&
    typeof session.lastChangeAt === "number"
  );
};

/** The sessions kept on the phone; anything unreadable is left out. */
export function parseSessions(raw: string | null): EditSessions {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw ?? "");
  } catch {
    return {};
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};

  const sessions: EditSessions = {};
  for (const value of Object.values(parsed)) {
    if (!isSession(value)) continue;
    sessions[value.splitId] = {
      splitId: value.splitId,
      routineIds: value.routineIds,
      startedAt: value.startedAt,
      lastChangeAt: value.lastChangeAt,
      finishRequested: (value as Partial<EditSession>).finishRequested === true,
    };
  }
  return sessions;
}

export const serializeSessions = (sessions: EditSessions) => JSON.stringify(sessions);

/** The split of a routine, from any cached list of routines (other cached values are skipped). */
export function splitOfRoutine(lists: unknown[], routineId: string): string | undefined {
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    const routine = (list as { id: string; split_id: string }[]).find((r) => r.id === routineId);
    if (routine) return routine.split_id;
  }
  return undefined;
}

/**
 * The routine of a routine exercise, from the cached exercise lists, whose key
 * is `["routineExercises", routineId, language]`.
 */
export function routineOfExercise(
  entries: [readonly unknown[], unknown][],
  routineExerciseId: string
): string | undefined {
  for (const [key, list] of entries) {
    if (
      typeof key[1] === "string" &&
      Array.isArray(list) &&
      (list as { id: string }[]).some((exercise) => exercise.id === routineExerciseId)
    ) {
      return key[1];
    }
  }
  return undefined;
}

/** What Finalizar says: how many were told, or why nobody was. */
export function finishOutcome(told: number, privacy: string | undefined) {
  if (told > 0) return "told" as const;
  return privacy === "private" ? ("private" as const) : ("nobody" as const);
}

/** A change to a routine was saved: where, as precisely as the caller knows. */
export type RoutineEdit =
  | { splitId: string; routineId?: string }
  | { routineId: string }
  | { routineExerciseId: string };

type Listener = (edit: RoutineEdit) => void;

const listeners = new Set<Listener>();

/** Listens to the changes saved to routines; returns how to stop. */
export function onRoutineEdit(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Called by the data hooks once a change to a routine is saved. */
export function reportRoutineEdit(edit: RoutineEdit) {
  for (const listener of listeners) {
    try {
      listener(edit);
    } catch (error) {
      // The change is saved either way; only the editing session missed it.
      reportError(error, { source: "storage" });
    }
  }
}
