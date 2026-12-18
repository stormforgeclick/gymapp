import { en } from "@/i18n/en";
import { es } from "@/i18n/es";
import { translate } from "@/i18n/translate";
import {
  deltaDirection,
  formatAxisValue,
  formatDelta,
  formatMetric,
  formatSet,
  formatShortDate,
  formatWeekDates,
} from "../formatMetric";

describe("formatShortDate", () => {
  it("writes the day and a short month the way the language does", () => {
    expect(formatShortDate(new Date(2026, 10, 24, 10), "es-ES")).toBe("24 nov");
    expect(formatShortDate(new Date(2026, 10, 24, 10), "en-US")).toBe("Nov 24");
  });
});

describe("formatWeekDates", () => {
  const now = new Date(2026, 11, 20, 12);

  it("writes the Monday and the Sunday of the week the way the language does", () => {
    expect(formatWeekDates(new Date(2026, 11, 7), "es-ES", now)).toEqual({ start: "7 dic", end: "13 dic" });
    expect(formatWeekDates(new Date(2026, 11, 7), "en-US", now)).toEqual({ start: "Dec 7", end: "Dec 13" });
  });

  it("crosses a month", () => {
    expect(formatWeekDates(new Date(2026, 10, 30), "es-ES", now)).toEqual({ start: "30 nov", end: "6 dic" });
  });

  it("adds the year when the week is not all in this year", () => {
    expect(formatWeekDates(new Date(2025, 11, 29), "es-ES", new Date(2026, 0, 20))).toEqual({
      start: "29 dic 2025",
      end: "4 ene 2026",
    });
    expect(formatWeekDates(new Date(2025, 5, 2), "en-US", now)).toEqual({
      start: "Jun 2, 2025",
      end: "Jun 8, 2025",
    });
  });
});

const tEs = (key: string, params?: Record<string, string | number>) => translate(es, key, params);
const tEn = (key: string, params?: Record<string, string | number>) => translate(en, key, params);

describe("formatMetric", () => {
  it("writes strength and weight in kilograms, with the language's decimal mark", () => {
    expect(formatMetric("e1rm", 92, "es-ES", tEs)).toBe("92 kg");
    expect(formatMetric("maxWeight", 82.5, "es-ES", tEs)).toBe("82,5 kg");
    expect(formatMetric("maxWeight", 82.5, "en-US", tEn)).toBe("82.5 kg");
  });

  it("writes volume in kilograms or tonnes", () => {
    expect(formatMetric("volume", 850, "es-ES", tEs)).toBe("850 kg");
    expect(formatMetric("volume", 8400, "es-ES", tEs)).toBe("8,4 t");
  });

  it("writes repetitions with the right plural", () => {
    expect(formatMetric("maxReps", 1, "es-ES", tEs)).toBe("1 rep");
    expect(formatMetric("maxReps", 10, "es-ES", tEs)).toBe("10 reps");
    expect(formatMetric("totalReps", 24, "en-US", tEn)).toBe("24 reps");
  });
});

// The chart's y axis has little room, so it leaves out "kg" and "reps" but keeps tonnes.
describe("formatAxisValue", () => {
  it("writes volume the way the readout does, in kilograms or tonnes", () => {
    expect(formatAxisValue("volume", 12500, "es-ES")).toBe("12,5 t");
    expect(formatAxisValue("volume", 850, "es-ES")).toBe("850 kg");
    expect(formatAxisValue("volume", 12500, "en-US")).toBe("12.5 t");
  });

  it("writes strength and weight as the number of kilograms", () => {
    expect(formatAxisValue("e1rm", 92.5, "es-ES")).toBe("92,5");
    expect(formatAxisValue("maxWeight", 100, "en-US")).toBe("100");
  });

  it("writes repetitions as a plain count", () => {
    expect(formatAxisValue("maxReps", 10, "es-ES")).toBe("10");
    expect(formatAxisValue("totalReps", 8.5, "es-ES")).toBe("8,5");
  });
});

describe("formatSet", () => {
  it("writes a set with weight as weight times reps", () => {
    expect(formatSet({ weight: 80, reps: 5 }, "es-ES")).toBe("80×5");
    expect(formatSet({ weight: 82.5, reps: 8 }, "es-ES")).toBe("82,5×8");
  });

  it("writes a set without weight as just the repetitions", () => {
    expect(formatSet({ weight: null, reps: 12 }, "es-ES")).toBe("×12");
    expect(formatSet({ weight: 0, reps: 12 }, "es-ES")).toBe("×12");
  });
});

describe("deltaDirection", () => {
  it("says whether the figure went up, down or stayed", () => {
    expect(deltaDirection(6)).toBe("up");
    expect(deltaDirection(-2.5)).toBe("down");
    expect(deltaDirection(0)).toBe("flat");
  });

  it("treats a change too small to show as no change", () => {
    expect(deltaDirection(0.03)).toBe("flat");
    expect(deltaDirection(-0.03)).toBe("flat");
  });
});

describe("formatDelta", () => {
  it("puts the sign in front of the amount", () => {
    expect(formatDelta("e1rm", 6, "es-ES", tEs)).toBe("+6 kg");
    expect(formatDelta("maxReps", -2, "es-ES", tEs)).toBe("−2 reps");
  });

  it("has no sign when nothing changed", () => {
    expect(formatDelta("e1rm", 0, "es-ES", tEs)).toBe("0 kg");
  });
});
