/**
 * Weeks as the dashboard counts them: Monday to Sunday, in the phone's own
 * time zone, so a workout at 11 pm still belongs to the day the person trained.
 */

export type WeekDay = {
  /** Midnight at the start of the day. */
  date: Date;
  trained: boolean;
  isToday: boolean;
  isFuture: boolean;
};

export type WeekCount = { weekStart: Date; count: number };

const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

// setDate (not adding milliseconds) so a day with a clock change is still one day.
const addDays = (date: Date, days: number) => {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
};

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;

/** The Monday, at midnight, of the week the date is in. */
export function startOfWeek(date: Date): Date {
  const start = midnight(date);
  const sinceMonday = (start.getDay() + 6) % 7;
  return addDays(start, -sinceMonday);
}

/** The date moved by whole weeks (back when negative) on the calendar, keeping its time of day. */
export function addWeeks(date: Date, weeks: number): Date {
  return addDays(date, 7 * weeks);
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How many calendar weeks (Monday to Sunday) the week of `to` is after the week
 * of `from`: 0 in the same week, negative when `to` is in an earlier one.
 */
export function weeksBetween(from: Date, to: Date): number {
  // A week with a clock change is an hour shorter or longer; rounding absorbs it.
  return Math.round((startOfWeek(to).getTime() - startOfWeek(from).getTime()) / WEEK_MS);
}

/** The seven days of the current week, Monday first, marking the ones with a workout. */
export function weekDays(workouts: Date[], now: Date): WeekDay[] {
  const trained = new Set(workouts.map(dayKey));
  const today = midnight(now).getTime();
  const monday = startOfWeek(now);

  return Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index);
    return {
      date,
      trained: trained.has(dayKey(date)),
      isToday: date.getTime() === today,
      isFuture: date.getTime() > today,
    };
  });
}

/** Workouts per week for the last `weeks` weeks, the current one last. */
export function weeklyCounts(workouts: Date[], now: Date, weeks: number): WeekCount[] {
  const first = addDays(startOfWeek(now), -7 * (weeks - 1));
  const counts = Array.from({ length: weeks }, (_, index) => ({
    weekStart: addDays(first, 7 * index),
    count: 0,
  }));

  for (const workout of workouts) {
    const start = startOfWeek(workout).getTime();
    const week = counts.find((item) => item.weekStart.getTime() === start);
    if (week) week.count += 1;
  }
  return counts;
}

/**
 * Weeks in a row with at least one workout, counted back from now. A current
 * week that has no workout yet does not break the streak: there is still time.
 */
export function weekStreak(workouts: Date[], now: Date): number {
  const trained = new Set(workouts.map((workout) => startOfWeek(workout).getTime()));
  let week = startOfWeek(now);
  if (!trained.has(week.getTime())) week = addDays(week, -7);

  let streak = 0;
  while (trained.has(week.getTime())) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

/** Workouts a week the person is aiming for: one per routine that has exercises. */
export function weeklyGoal(routines: { quantity: number }[]): number {
  return routines.filter((routine) => routine.quantity > 0).length;
}
