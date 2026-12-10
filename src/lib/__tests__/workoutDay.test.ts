import { daysBetween, shiftDays, workoutDay } from "../workoutDay";

/** A moment of the device's own time zone. */
const local = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute);
const iso = (day: number, hour: number, minute = 0) => local(day, hour, minute).toISOString();
const dayOf = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()];

describe("workoutDay", () => {
  it("is the day most of the sets were checked", () => {
    // Started late on the 20th; one set before midnight, three after.
    const day = workoutDay(iso(20, 23, 30), [iso(20, 23, 50), iso(21, 0, 10), iso(21, 0, 20), iso(21, 0, 30)]);

    expect(dayOf(day)).toEqual([2026, 11, 21]);
  });

  it("takes the earliest day when two days have as many sets", () => {
    const day = workoutDay(iso(20, 23, 0), [iso(21, 0, 10), iso(20, 23, 40), iso(21, 0, 5), iso(20, 23, 50)]);

    expect(dayOf(day)).toEqual([2026, 11, 20]);
  });

  it("is the day the workout was started when no set has a time", () => {
    const day = workoutDay(iso(20, 23, 30), [null, undefined]);

    expect(dayOf(day)).toEqual([2026, 11, 20]);
    expect(day.toISOString()).toBe(iso(20, 23, 30));
  });

  it("is the day the workout was started when it has no sets", () => {
    expect(dayOf(workoutDay(iso(20, 9), []))).toEqual([2026, 11, 20]);
    expect(dayOf(workoutDay(iso(20, 9)))).toEqual([2026, 11, 20]);
  });

  it("only counts the sets that have a time", () => {
    const day = workoutDay(iso(20, 23, 30), [iso(21, 0, 10), null, null, null]);

    expect(dayOf(day)).toEqual([2026, 11, 21]);
  });

  it("answers the first set checked on that day", () => {
    const day = workoutDay(iso(20, 23, 30), [iso(21, 0, 30), iso(20, 23, 50), iso(21, 0, 10)]);

    expect(day.toISOString()).toBe(iso(21, 0, 10));
  });

  // Node can't switch time zones while it runs on every system, so this uses the
  // device's own: 22:00 on the 20th and 01:00 and 01:30 on the 21st, local time.
  // Behind UTC (in the Americas) all three fall on the 21st in UTC, and well
  // ahead of it (Asia, Oceania) all three fall on the 20th, so splitting the days
  // in UTC would answer the first set, on the 20th.
  it("splits the days at local midnight, not at UTC midnight", () => {
    const day = workoutDay(iso(20, 21, 45), [iso(20, 22), iso(21, 1), iso(21, 1, 30)]);

    expect(dayOf(day)).toEqual([2026, 11, 21]);
    expect(day.toISOString()).toBe(iso(21, 1));
  });
});

describe("daysBetween", () => {
  it("counts the calendar days from one day to another, whatever the time", () => {
    expect(daysBetween(local(20, 9), local(23, 7))).toBe(3);
    expect(daysBetween(local(23, 7), local(20, 9))).toBe(-3);
  });

  it("is 0 on the same day, from its first minute to its last", () => {
    expect(daysBetween(local(20, 0, 0), local(20, 23, 59))).toBe(0);
    expect(daysBetween(local(20, 23, 59), local(20, 0, 0))).toBe(0);
  });

  // The local day boundary: a minute apart, but on two days of the phone.
  it("is 1 across local midnight, a minute apart", () => {
    expect(daysBetween(local(20, 23, 59), local(21, 0, 1))).toBe(1);
    expect(daysBetween(local(21, 0, 1), local(20, 23, 59))).toBe(-1);
  });

  it("counts across months and years", () => {
    expect(daysBetween(new Date(2026, 11, 31, 22), new Date(2027, 0, 1, 1))).toBe(1);
    expect(daysBetween(new Date(2026, 0, 31, 12), new Date(2026, 2, 1, 12))).toBe(29);
  });

  // In a time zone with summer time these days are 23 and 25 hours long; the count stays whole.
  it("counts whole days across the clock changes", () => {
    expect(daysBetween(new Date(2026, 2, 28, 12), new Date(2026, 2, 30, 12))).toBe(2);
    expect(daysBetween(new Date(2026, 9, 24, 12), new Date(2026, 9, 26, 12))).toBe(2);
  });
});

describe("shiftDays", () => {
  it("moves a moment by whole days and keeps its local time of day", () => {
    expect(shiftDays(iso(20, 23, 50), 3)).toBe(iso(23, 23, 50));
    expect(shiftDays(iso(20, 0, 10), -2)).toBe(iso(18, 0, 10));
  });

  it("keeps the local time of day across a clock change", () => {
    const before = new Date(2026, 2, 27, 19, 0).toISOString();

    expect(shiftDays(before, 7)).toBe(new Date(2026, 3, 3, 19, 0).toISOString());
  });

  it("leaves a missing time missing, and 0 days the same moment", () => {
    expect(shiftDays(null, 3)).toBeNull();
    expect(shiftDays(iso(20, 9), 0)).toBe(iso(20, 9));
  });
});
