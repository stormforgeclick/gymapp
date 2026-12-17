import type { TranslationKey } from "@/i18n";

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** "hace 5 min", "hace 3 h", "hace 2 días"; under a minute (or ahead of now) "ahora". */
export function timeAgo(t: Translate, iso: string, now: number): string {
  const elapsed = now - Date.parse(iso);
  if (!(elapsed >= MINUTE)) return t("activity.time.now");
  if (elapsed < HOUR) return t("activity.time.minutes", { count: Math.floor(elapsed / MINUTE) });
  if (elapsed < DAY) return t("activity.time.hours", { count: Math.floor(elapsed / HOUR) });
  return t("activity.time.days", { count: Math.floor(elapsed / DAY) });
}
