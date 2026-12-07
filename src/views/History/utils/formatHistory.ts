import type { WorkoutSet } from "@/hooks/api/workouts/queries";
import { formatWeight } from "@/lib/numbers";
import { capitalize } from "@/lib/text";

/**
 * The day of a workout: "Viernes, 20 nov" / "Friday, Nov 20". The year is only
 * added when it is not the current one.
 */
export function formatWorkoutDate(iso: string, locale: string, now: Date): string {
  const date = new Date(iso);
  const text = date.toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "short",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return capitalize(text);
}

/**
 * One logged set the way a lifting log writes it: "70×8", "×9" when it carried
 * no weight, and a dash for reps that were never written.
 */
export function formatLoggedSet(set: WorkoutSet, locale: string): string {
  const reps = set.reps ?? "—";
  return set.weight !== null && set.weight > 0
    ? `${formatWeight(set.weight, locale)}×${reps}`
    : `×${reps}`;
}
