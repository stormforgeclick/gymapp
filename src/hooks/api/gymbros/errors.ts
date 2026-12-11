import type { TranslationKey } from "@/i18n";
import { errorKind } from "@/lib/errors";

/** The message to show when a gymbro action (request, answer, remove) fails. */
export const gymbroErrorKey = (error: unknown): TranslationKey =>
  errorKind(error) === "unavailable"
    ? "gymbros.errorUnavailable"
    : "gymbros.errorGeneric";

/** The message to show when copying someone's whole split fails. */
export const importSplitErrorKey = (error: unknown): TranslationKey =>
  errorKind(error) === "unavailable"
    ? "gymbros.splitUnavailable"
    : "gymbros.errorGeneric";

/** The message to show when copying a shared routine fails. */
export const importRoutineErrorKey = (error: unknown): TranslationKey =>
  errorKind(error) === "unavailable"
    ? "sharedRoutine.noLongerAvailable"
    : "sharedRoutine.saveError";
