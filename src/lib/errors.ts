export type ErrorKind = "routineEmpty" | "nameTaken" | "unavailable" | "unknown";

// The database reports these cases only through the text of its exceptions.
const MARKERS: [text: string, kind: ErrorKind][] = [
  ["has no exercises", "routineEmpty"],
  ["already exists", "nameTaken"],
  ["unavailable", "unavailable"],
  // import_split when the split is no longer shared with you.
  ["cannot import", "unavailable"],
];

/** Which known failure an error from the database is, or "unknown". */
export function errorKind(error: unknown): ErrorKind {
  const message = (error as { message?: unknown } | null | undefined)?.message;
  if (typeof message !== "string") return "unknown";

  return MARKERS.find(([text]) => message.includes(text))?.[1] ?? "unknown";
}

const textOf = (error: unknown, field: "message" | "code") => {
  const value = (error as Record<string, unknown> | null | undefined)?.[field];
  return typeof value === "string" ? value : null;
};

// What supabase-js answers when a request never got an answer from the server.
const NETWORK_FAILURE =
  /network request failed|failed to fetch|fetch failed|networkerror|^FetchError|^AbortError/i;

/**
 * A request that could not reach the server (no signal, a timeout): trying it
 * again later can work, unlike an answer of the database.
 */
export function isNetworkError(error: unknown): boolean {
  const message = textOf(error, "message");
  return message !== null && NETWORK_FAILURE.test(message);
}

/**
 * The database refused a row because one with the same value of that unique
 * constraint exists (Postgres 23505), for example the same id sent twice.
 */
export function isDuplicateKey(error: unknown, constraint: string): boolean {
  return (
    textOf(error, "code") === "23505" &&
    (textOf(error, "message") ?? "").includes(`"${constraint}"`)
  );
}

/** A change waits for a session: it is sent once the person signs in again. */
export class SignedOutError extends Error {
  constructor() {
    super("Not signed in");
    this.name = "SignedOutError";
  }
}

/**
 * A change of a workout that was discarded: it is not sent, since the workout is
 * gone. Expected, so it is not reported.
 */
export class DiscardedWorkoutError extends Error {
  constructor() {
    super("The workout was discarded");
    this.name = "DiscardedWorkoutError";
  }
}

/**
 * Keeps the HTTP status of a database answer on its error (supabase-js answers it
 * apart), so a server that failed for a moment can be told from a refusal.
 */
export function withStatus<T>(error: T, status: number | undefined): T {
  if (error && typeof error === "object" && typeof status === "number") {
    Object.assign(error, { status });
  }
  return error;
}

// Codes of the database refusing the change itself: a raised exception or a constraint.
const DATABASE_REFUSAL = /^(P0|23)/;
const TIMEOUT = /^TimeoutError|timed out|timeout/i;

/**
 * A failure that trying again later can fix: no connection, a timeout, a server
 * error (5xx), too many requests (429), a request timeout (408), or no session.
 * A refusal of the database (a raised exception, a constraint, row level
 * security...) is not: trying again gives the same answer.
 */
export function isTransientError(error: unknown): boolean {
  if (error instanceof SignedOutError || isNetworkError(error)) return true;
  const status = (error as { status?: unknown } | null | undefined)?.status;
  if (status === 408 || status === 429) return true;
  if (typeof status === "number" && status >= 500) {
    return !DATABASE_REFUSAL.test(textOf(error, "code") ?? "");
  }
  return TIMEOUT.test(textOf(error, "message") ?? "");
}

// PT409 reaches the app as HTTP 409 (PostgREST turns a PTxxx code into that
// status); P0409 is the code before 20261217100000_review_details, sent as a 500.
const ALREADY_MOVED = ["PT409", "P0409"];

/**
 * The database refused to move a workout because it no longer starts where the
 * app saw it (PT409, from move_finished_workout): the move was already made, its
 * answer lost, or something else moved it. Reading the workout again shows where it is.
 */
export function isWorkoutAlreadyMoved(error: unknown): boolean {
  return ALREADY_MOVED.includes(textOf(error, "code") ?? "");
}
