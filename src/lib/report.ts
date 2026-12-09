import { DiscardedWorkoutError, errorKind } from "./errors";

export type ErrorContext = {
  /** Where the error was caught; "sync" is a workout change that keeps failing. */
  source: "query" | "mutation" | "boundary" | "storage" | "sync";
  /** The query or mutation key. */
  key?: readonly unknown[];
  /** How many times in a row it failed, for a change that keeps failing. */
  failureCount?: number;
  /** The error code of the last failure (a Postgres or PostgREST code). */
  code?: string;
  /** The HTTP status of the last failure. */
  status?: number;
};

export type ErrorReporter = (error: Error, context: ErrorContext) => void;

let reporter: ErrorReporter | null = null;

/** Where unexpected errors go (a crash reporting service); `null` drops them. */
export function setErrorReporter(next: ErrorReporter | null) {
  reporter = next;
}

/** Prints to the console, for development builds. */
export const devConsoleReporter: ErrorReporter = (error, context) => {
  console.warn(`[error:${context.source}]`, error);
};

function toError(value: unknown): Error {
  if (value instanceof Error) return value;

  // The database client rejects with plain objects that carry a message.
  const message = (value as { message?: unknown } | null | undefined)?.message;
  if (typeof message === "string") return new Error(message, { cause: value });

  if (typeof value === "string") return new Error(value);
  return new Error("Unknown error", { cause: value });
}

/**
 * Reports an error nobody has handled. Failures the app already explains to the
 * person (a routine without exercises, a name that is taken...) are expected and
 * left out, so the reporter only sees what is worth looking at. Never throws:
 * reporting must not be what breaks the app.
 */
export function reportError(error: unknown, context: ErrorContext) {
  if (!reporter || errorKind(error) !== "unknown") return;
  // A change dropped with its discarded workout is expected.
  if (error instanceof DiscardedWorkoutError) return;

  try {
    reporter(toError(error), context);
  } catch {
    // A broken reporter has nowhere left to report to.
  }
}
