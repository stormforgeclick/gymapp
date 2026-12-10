/**
 * The day a workout counts on: the local day (the phone's time zone) on which
 * most of its sets were checked. On a tie the earliest of those days wins. When
 * no set has a time (sets done before the time was kept), it is the day the
 * workout was started.
 *
 * The answer is a moment of that day: the first set checked on it, or the start
 * of the workout when it falls back, so workouts of the same day keep their order.
 *
 * @param startedAt When the workout was started.
 * @param completedTimes When each checked set was checked; null or missing for a set without a time.
 */
export function workoutDay(
  startedAt: string,
  completedTimes: readonly (string | null | undefined)[] = []
): Date {
  const times = completedTimes
    .flatMap((value) => (value ? [new Date(value)] : []))
    .sort((a, b) => a.getTime() - b.getTime());

  // Oldest day first, so on a tie the first one found stays.
  const days = new Map<string, { first: Date; count: number }>();
  for (const time of times) {
    const key = `${time.getFullYear()}-${time.getMonth()}-${time.getDate()}`;
    const day = days.get(key);
    if (day) day.count += 1;
    else days.set(key, { first: time, count: 1 });
  }

  let chosen: { first: Date; count: number } | null = null;
  for (const day of days.values()) {
    if (!chosen || day.count > chosen.count) chosen = day;
  }
  return chosen ? chosen.first : new Date(startedAt);
}
