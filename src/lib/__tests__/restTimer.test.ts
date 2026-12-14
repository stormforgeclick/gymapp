import {
  DEFAULT_REST_TIMER_SECONDS,
  MAX_REST_TIMER_SECONDS,
  MIN_REST_TIMER_SECONDS,
  REST_TIMER_PRESETS,
  REST_TIMER_STEP_SECONDS,
  adjustEndsAt,
  clampRestSeconds,
  computeRemainingSeconds,
  formatRestTime,
} from "../restTimer";

describe("restTimer", () => {
  it("exposes expected defaults and presets", () => {
    expect(DEFAULT_REST_TIMER_SECONDS).toBe(90);
    expect(MIN_REST_TIMER_SECONDS).toBe(15);
    expect(MAX_REST_TIMER_SECONDS).toBe(600);
    expect(REST_TIMER_STEP_SECONDS).toBe(15);
    expect(REST_TIMER_PRESETS).toEqual([60, 90, 120, 180]);
  });

  describe("clampRestSeconds", () => {
    it("rounds and keeps valid values within bounds", () => {
      expect(clampRestSeconds(90)).toBe(90);
      expect(clampRestSeconds(45.4)).toBe(45);
      expect(clampRestSeconds(45.6)).toBe(46);
    });

    it("clamps below minimum and above maximum", () => {
      expect(clampRestSeconds(5)).toBe(MIN_REST_TIMER_SECONDS);
      expect(clampRestSeconds(-30)).toBe(MIN_REST_TIMER_SECONDS);
      expect(clampRestSeconds(999)).toBe(MAX_REST_TIMER_SECONDS);
    });

    it("falls back to default for non-finite values", () => {
      expect(clampRestSeconds(Number.NaN)).toBe(DEFAULT_REST_TIMER_SECONDS);
      expect(clampRestSeconds(Number.POSITIVE_INFINITY)).toBe(DEFAULT_REST_TIMER_SECONDS);
      expect(clampRestSeconds(Number.NEGATIVE_INFINITY)).toBe(DEFAULT_REST_TIMER_SECONDS);
    });
  });

  describe("computeRemainingSeconds", () => {
    it("rounds up partial seconds and never returns less than 0", () => {
      expect(computeRemainingSeconds(10_500, 10_000)).toBe(1);
      expect(computeRemainingSeconds(11_000, 10_000)).toBe(1);
      expect(computeRemainingSeconds(10_000, 10_000)).toBe(0);
      expect(computeRemainingSeconds(8_000, 10_000)).toBe(0);
    });
  });

  describe("formatRestTime", () => {
    it("formats seconds as m:ss and clamps negative values to 0:00", () => {
      expect(formatRestTime(90)).toBe("1:30");
      expect(formatRestTime(60)).toBe("1:00");
      expect(formatRestTime(5)).toBe("0:05");
      expect(formatRestTime(0)).toBe("0:00");
      expect(formatRestTime(-10)).toBe("0:00");
      expect(formatRestTime(600)).toBe("10:00");
    });
  });

  describe("adjustEndsAt", () => {
    const now = 100_000;

    it("adds and subtracts seconds within bounds", () => {
      expect(adjustEndsAt(now + 45_000, 15, now)).toBe(now + 60_000);
      expect(adjustEndsAt(now + 45_000, -15, now)).toBe(now + 30_000);
    });

    it("clamps to now when subtracting past zero and to MAX when exceeding max", () => {
      expect(adjustEndsAt(now + 10_000, -15, now)).toBe(now);
      expect(adjustEndsAt(now + MAX_REST_TIMER_SECONDS * 1000, 60, now)).toBe(
        now + MAX_REST_TIMER_SECONDS * 1000
      );
    });
  });
});
