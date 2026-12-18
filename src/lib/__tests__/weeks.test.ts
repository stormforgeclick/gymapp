import { runInThisContext } from "vm";

import { addWeeks, startOfWeek, weekDays, weekStreak, weeklyCounts, weeklyGoal, weeksBetween } from "../weeks";

// Local-time dates, so nothing depends on the time zone. "Today" is Sunday 29 Nov 2026,
// and weeks run from Monday to Sunday.
const day = (month: number, date: number, hour = 10) => new Date(2026, month - 1, date, hour);
const sunday = day(11, 29, 12);

describe("startOfWeek", () => {
  it("is the Monday at midnight of the week the date is in", () => {
    expect(startOfWeek(day(11, 25, 15))).toEqual(day(11, 23, 0));
  });

  it("goes back six days from a Sunday, since the week ends there", () => {
    expect(startOfWeek(sunday)).toEqual(day(11, 23, 0));
  });

  it("keeps a Monday and only clears the time", () => {
    expect(startOfWeek(day(11, 23, 18))).toEqual(day(11, 23, 0));
  });

  it("crosses a month and a year boundary", () => {
    expect(startOfWeek(new Date(2027, 0, 1, 9))).toEqual(new Date(2026, 11, 28, 0));
  });

  it("does not change the date it is given", () => {
    const date = day(11, 25, 15);

    startOfWeek(date);

    expect(date).toEqual(day(11, 25, 15));
  });
});

/**
 * Runs the tests of the block in a time zone with clock changes, then puts the
 * machine's back. Jest hands tests a copy of the environment variables, so the
 * zone is set on Node's own process, which the engine's clock reads.
 */
const inMadrid = () => {
  const nodeProcess = runInThisContext("process") as NodeJS.Process;
  const variables = nodeProcess["env"];
  const previous = variables["TZ"];
  beforeAll(() => {
    variables["TZ"] = "Europe/Madrid";
  });
  afterAll(() => {
    if (previous === undefined) delete variables["TZ"];
    else variables["TZ"] = previous;
  });
};

const HOUR = 60 * 60 * 1000;

describe("weeks across a clock change (Europe/Madrid)", () => {
  inMadrid();

  it("runs in a time zone where those weeks are 167 h and 169 h long", () => {
    expect(new Date(2026, 2, 30).getTime() - new Date(2026, 2, 23).getTime()).toBe(167 * HOUR);
    expect(new Date(2026, 9, 26).getTime() - new Date(2026, 9, 19).getTime()).toBe(169 * HOUR);
  });

  it("starts the week on Monday 00:00 local time, also after the clocks move", () => {
    expect(startOfWeek(new Date(2026, 2, 29, 23, 30))).toEqual(new Date(2026, 2, 23));
    expect(startOfWeek(new Date(2026, 2, 30, 0, 10))).toEqual(new Date(2026, 2, 30));
    expect(startOfWeek(new Date(2026, 9, 25, 23, 30))).toEqual(new Date(2026, 9, 19));
    expect(startOfWeek(new Date(2026, 9, 26, 0, 10))).toEqual(new Date(2026, 9, 26));
  });
});

describe("addWeeks", () => {
  it("moves a date by whole weeks, back or forward, keeping its time", () => {
    expect(addWeeks(day(11, 23, 0), -1)).toEqual(day(11, 16, 0));
    expect(addWeeks(day(11, 23, 9), 2)).toEqual(day(12, 7, 9));
  });

  it("does not change the date it is given", () => {
    const date = day(11, 23, 0);

    addWeeks(date, 3);

    expect(date).toEqual(day(11, 23, 0));
  });

  describe("across a clock change", () => {
    inMadrid();

    it("lands on the Monday at midnight, not an hour off", () => {
      expect(addWeeks(new Date(2026, 2, 23), 1)).toEqual(new Date(2026, 2, 30));
      expect(addWeeks(new Date(2026, 9, 26), -1)).toEqual(new Date(2026, 9, 19));
    });
  });
});

describe("weeksBetween", () => {
  it("is 0 within the same week, Monday 00:00 to Sunday night", () => {
    expect(weeksBetween(day(11, 23, 0), sunday)).toBe(0);
    expect(weeksBetween(new Date(2026, 10, 29, 23, 59), day(11, 23, 0))).toBe(0);
  });

  it("counts the calendar weeks from the first date's week to the second's", () => {
    // Sunday night to Monday morning is a week apart; a full 7 days inside a week is not more.
    expect(weeksBetween(new Date(2026, 10, 22, 23, 59), day(11, 23, 0))).toBe(1);
    expect(weeksBetween(day(10, 26, 0), sunday)).toBe(4);
    expect(weeksBetween(day(10, 25, 23), sunday)).toBe(5);
  });

  it("is negative when the first date is in a later week", () => {
    expect(weeksBetween(day(11, 30, 0), sunday)).toBe(-1);
  });

  it("crosses a year boundary", () => {
    expect(weeksBetween(day(12, 27, 10), new Date(2027, 0, 4, 9))).toBe(2);
  });

  describe("across a clock change", () => {
    inMadrid();

    it("counts calendar weeks, not 168 h windows", () => {
      // Spring: Sunday 23:45 is less than 168 h before Monday 00:30 a week later... and still last week.
      expect(weeksBetween(new Date(2026, 2, 29, 23, 45), new Date(2026, 2, 30, 0, 30))).toBe(1);
      expect(weeksBetween(new Date(2026, 2, 23, 0, 15), new Date(2026, 2, 29, 23, 59))).toBe(0);
      // Autumn: the 169 h week still holds its Monday 00:15 and Sunday 23:45.
      expect(weeksBetween(new Date(2026, 9, 19, 0, 15), new Date(2026, 9, 25, 23, 45))).toBe(0);
      expect(weeksBetween(new Date(2026, 9, 19, 0, 15), new Date(2026, 9, 26, 0, 15))).toBe(1);
      expect(weeksBetween(new Date(2026, 1, 23, 12), new Date(2026, 3, 6, 12))).toBe(6);
    });
  });
});

describe("weekDays", () => {
  const wednesday = day(11, 25, 12);

  it("has the seven days of the week, Monday first", () => {
    const days = weekDays([], wednesday);

    expect(days).toHaveLength(7);
    expect(days[0].date).toEqual(day(11, 23, 0));
    expect(days[6].date).toEqual(day(11, 29, 0));
  });

  it("marks the days a workout was finished", () => {
    const days = weekDays([day(11, 23, 8), day(11, 25, 20)], wednesday);

    expect(days.map((d) => d.trained)).toEqual([true, false, true, false, false, false, false]);
  });

  it("counts two workouts on one day as that day trained", () => {
    const days = weekDays([day(11, 24, 8), day(11, 24, 19)], wednesday);

    expect(days.filter((d) => d.trained)).toHaveLength(1);
  });

  it("ignores workouts from other weeks", () => {
    const days = weekDays([day(11, 22, 10), day(11, 30, 10)], wednesday);

    expect(days.some((d) => d.trained)).toBe(false);
  });

  it("says which day is today and which are still to come", () => {
    const days = weekDays([], wednesday);

    expect(days.map((d) => d.isToday)).toEqual([false, false, true, false, false, false, false]);
    expect(days.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true]);
  });
});

describe("weeklyCounts", () => {
  it("has one entry per week, the current week last", () => {
    const counts = weeklyCounts([], sunday, 12);

    expect(counts).toHaveLength(12);
    expect(counts[11].weekStart).toEqual(day(11, 23, 0));
    expect(counts[0].weekStart).toEqual(day(9, 7, 0));
  });

  it("counts the workouts of each week", () => {
    const counts = weeklyCounts([day(11, 24), day(11, 27), day(11, 17)], sunday, 12);

    expect(counts[11].count).toBe(2);
    expect(counts[10].count).toBe(1);
    expect(counts[9].count).toBe(0);
  });

  it("leaves out workouts older than the weeks asked for", () => {
    const counts = weeklyCounts([day(9, 5), day(9, 8)], sunday, 12);

    expect(counts[0].count).toBe(1);
    expect(counts.reduce((sum, week) => sum + week.count, 0)).toBe(1);
  });

  it("takes the number of weeks it is given", () => {
    expect(weeklyCounts([], sunday, 4)).toHaveLength(4);
  });
});

describe("weekStreak", () => {
  it("is 0 when nothing was trained", () => {
    expect(weekStreak([], sunday)).toBe(0);
  });

  it("counts the weeks in a row that have a workout, this one included", () => {
    expect(weekStreak([day(11, 24), day(11, 17), day(11, 10)], sunday)).toBe(3);
  });

  it("does not break because this week has no workout yet", () => {
    expect(weekStreak([day(11, 17), day(11, 10)], sunday)).toBe(2);
  });

  it("stops at the first week without a workout", () => {
    expect(weekStreak([day(11, 24), day(11, 10)], sunday)).toBe(1);
  });

  it("is 0 once a whole week has passed without training", () => {
    expect(weekStreak([day(11, 10)], sunday)).toBe(0);
  });

  it("counts a week once however many workouts it has", () => {
    expect(weekStreak([day(11, 24), day(11, 25), day(11, 27)], sunday)).toBe(1);
  });
});

describe("weeklyGoal", () => {
  it("is the number of routines that have exercises", () => {
    expect(weeklyGoal([{ quantity: 4 }, { quantity: 0 }, { quantity: 2 }])).toBe(2);
  });

  it("is 0 when there is nothing to train", () => {
    expect(weeklyGoal([])).toBe(0);
    expect(weeklyGoal([{ quantity: 0 }])).toBe(0);
  });
});
