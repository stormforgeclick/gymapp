export const DEFAULT_REST_TIMER_SECONDS = 90;
export const MIN_REST_TIMER_SECONDS = 15;
export const MAX_REST_TIMER_SECONDS = 600;
export const REST_TIMER_STEP_SECONDS = 15;
export const REST_TIMER_PRESETS = [60, 90, 120, 180] as const;

/** Clamps a rest duration to the valid range [15, 600], falling back to 90s for non-finite inputs. */
export function clampRestSeconds(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_REST_TIMER_SECONDS;
  return Math.min(MAX_REST_TIMER_SECONDS, Math.max(MIN_REST_TIMER_SECONDS, Math.round(seconds)));
}

/** Whole remaining seconds until `endsAtMs`, rounded up and never below 0. */
export function computeRemainingSeconds(endsAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
}

/** Formats seconds as `m:ss` (e.g. `90` -> `"1:30"`, `5` -> `"0:05"`). */
export function formatRestTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

/** Shifts a target end timestamp by `deltaSeconds`, clamped between `nowMs` and `nowMs + MAX_REST_TIMER_SECONDS * 1000`. */
export function adjustEndsAt(endsAtMs: number, deltaSeconds: number, nowMs: number): number {
  const shifted = endsAtMs + deltaSeconds * 1000;
  return Math.min(nowMs + MAX_REST_TIMER_SECONDS * 1000, Math.max(nowMs, shifted));
}
