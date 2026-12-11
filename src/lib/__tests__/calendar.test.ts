import { addMonths, isSameDay, isSameMonth, monthGrid, startOfDay, startOfMonth } from "../calendar";

// Local-time dates, so nothing depends on the time zone.
const day = (month: number, date: number, hour = 0) => new Date(2026, month - 1, date, hour);
const dates = (grid: (Date | null)[]) => grid.map((cell) => (cell ? cell.getDate() : null));

describe("startOfMonth", () => {
  it("is the first of the month at midnight", () => {
    expect(startOfMonth(day(11, 20, 15))).toEqual(day(11, 1));
  });
});

describe("addMonths", () => {
  it("goes to the first of the month before or after", () => {
    expect(addMonths(day(11, 20, 15), 1)).toEqual(day(12, 1));
    expect(addMonths(day(11, 20, 15), -1)).toEqual(day(10, 1));
  });

  // From the 31st, a short month is not skipped.
  it("does not skip a short month", () => {
    expect(addMonths(day(1, 31), 1)).toEqual(day(2, 1));
  });

  it("crosses the year", () => {
    expect(addMonths(day(12, 5), 1)).toEqual(new Date(2027, 0, 1));
    expect(addMonths(day(1, 5), -1)).toEqual(new Date(2025, 11, 1));
  });
});

describe("isSameDay / isSameMonth", () => {
  it("compare local days and months, whatever the time", () => {
    expect(isSameDay(day(11, 20, 0), day(11, 20, 23))).toBe(true);
    expect(isSameDay(day(11, 20, 23), day(11, 21, 0))).toBe(false);
    expect(isSameMonth(day(11, 1), day(11, 30, 23))).toBe(true);
    expect(isSameMonth(day(11, 30), day(12, 1))).toBe(false);
    expect(isSameMonth(day(11, 1), new Date(2025, 10, 1))).toBe(false);
  });
});

describe("monthGrid", () => {
  // November 2026 starts on a Sunday: six empty cells before it, Monday first.
  it("lays the month out in weeks from Monday, with empty cells around it", () => {
    const grid = monthGrid(day(11, 20));

    expect(grid).toHaveLength(42);
    expect(dates(grid.slice(0, 7))).toEqual([null, null, null, null, null, null, 1]);
    expect(dates(grid.slice(35))).toEqual([30, null, null, null, null, null, null]);
    expect(grid[6]).toEqual(day(11, 1));
  });

  // June 2026 starts on a Monday and ends on a Tuesday.
  it("needs no empty cell before a month that starts on Monday", () => {
    const grid = monthGrid(day(6, 10));

    expect(grid).toHaveLength(35);
    expect(dates(grid.slice(0, 7))).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(dates(grid.slice(28))).toEqual([29, 30, null, null, null, null, null]);
  });

  // February 2027 starts on a Monday and has exactly four weeks.
  it("is four weeks for a February that fits them exactly", () => {
    expect(dates(monthGrid(new Date(2027, 1, 14)))).toEqual(
      Array.from({ length: 28 }, (_, index) => index + 1)
    );
  });

  it("gives every day at midnight", () => {
    expect(monthGrid(day(11, 20, 15)).filter(Boolean).every((cell) => cell!.getHours() === 0)).toBe(true);
  });
});

describe("startOfDay", () => {
  it("is midnight of the same local day", () => {
    expect(startOfDay(new Date(2026, 10, 20, 23, 59, 30))).toEqual(day(11, 20));
    expect(startOfDay(day(11, 20))).toEqual(day(11, 20));
  });
});
