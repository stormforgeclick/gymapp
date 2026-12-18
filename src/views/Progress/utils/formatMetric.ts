import type { ProgressSet } from "@/hooks/api/progress/queries";
import type { TranslationKey } from "@/i18n";
import { formatVolume, formatWeight } from "@/lib/numbers";
import type { Metric } from "@/lib/progress";

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** A value of the chosen metric with its unit: "92 kg", "8.4 t", "10 reps". */
export function formatMetric(metric: Metric, value: number, locale: string, t: Translate): string {
  switch (metric) {
    case "e1rm":
    case "maxWeight":
      return t("progress.kg", { weight: formatWeight(value, locale) });
    case "volume":
      return formatVolume(value, locale);
    case "maxReps":
    case "totalReps":
      return t("progress.reps", { count: value });
  }
}

/**
 * A value of the chosen metric on the chart's y axis, which has little room: volume keeps
 * its unit as the readout writes it ("12,5 t"), weights and repetitions are plain numbers.
 */
export function formatAxisValue(metric: Metric, value: number, locale: string): string {
  return metric === "volume" ? formatVolume(value, locale) : formatWeight(value, locale);
}

/** "24 nov" / "Nov 24": the day and a short month, in the order the language writes them. */
export function formatShortDate(date: Date, locale: string): string {
  return date.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

/**
 * The Monday and the Sunday of the week that starts on `weekStart`, written like
 * `formatShortDate` ("7 dic" / "Dec 7"), with the year when the week is not all
 * in the year of `now`.
 */
export function formatWeekDates(weekStart: Date, locale: string, now: Date): { start: string; end: string } {
  const sunday = new Date(weekStart);
  // setDate (not adding milliseconds) so a week with a clock change still ends on Sunday.
  sunday.setDate(sunday.getDate() + 6);
  const year = now.getFullYear();
  const withYear = weekStart.getFullYear() !== year || sunday.getFullYear() !== year;
  const write = (date: Date) =>
    withYear
      ? date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" })
      : formatShortDate(date, locale);
  return { start: write(weekStart), end: write(sunday) };
}

/** One set the way a lifting log writes it: "80×5", or "×12" when it carried no weight. */
export function formatSet(set: ProgressSet, locale: string): string {
  return set.weight !== null && set.weight > 0
    ? `${formatWeight(set.weight, locale)}×${set.reps}`
    : `×${set.reps}`;
}

/** Below this the change rounds to nothing on screen, so it is not called a change. */
const FLAT_BELOW = 0.05;

export function deltaDirection(delta: number): "up" | "down" | "flat" {
  if (Math.abs(delta) < FLAT_BELOW) return "flat";
  return delta > 0 ? "up" : "down";
}

/** A change with its sign: "+6 kg", "−2 reps" (a real minus sign, not a hyphen). */
export function formatDelta(metric: Metric, delta: number, locale: string, t: Translate): string {
  const amount = formatMetric(metric, Math.abs(delta), locale, t);
  const direction = deltaDirection(delta);
  if (direction === "up") return `+${amount}`;
  if (direction === "down") return `−${amount}`;
  return amount;
}
