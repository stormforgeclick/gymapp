import { workoutDay } from "../workoutDay";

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
