import {
  barLayout,
  linePath,
  linearScale,
  nearestIndex,
  niceTicks,
  roundedTopBar,
} from "../chart";

describe("linearScale", () => {
  it("maps both ends of the domain to both ends of the range", () => {
    const scale = linearScale([0, 10], [0, 100]);

    expect(scale(0)).toBe(0);
    expect(scale(10)).toBe(100);
    expect(scale(5)).toBe(50);
  });

  it("can run backwards, which is how a y axis goes (up is a smaller pixel)", () => {
    const scale = linearScale([0, 10], [100, 0]);

    expect(scale(0)).toBe(100);
    expect(scale(2.5)).toBe(75);
  });

  it("puts everything in the middle when the domain is a single value", () => {
    expect(linearScale([5, 5], [0, 100])(5)).toBe(50);
  });
});

describe("niceTicks", () => {
  it("picks round steps that cover the whole range", () => {
    expect(niceTicks(86, 92, 4)).toEqual([86, 88, 90, 92]);
    expect(niceTicks(83, 92, 4)).toEqual([80, 85, 90, 95]);
  });

  it("starts at zero for a range that starts there", () => {
    expect(niceTicks(0, 100, 4)).toEqual([0, 50, 100]);
    expect(niceTicks(0, 1250, 4)).toEqual([0, 500, 1000, 1500]);
  });

  it("jumps to the next power of ten when 5 would give too many ticks", () => {
    expect(niceTicks(0, 240, 4)).toEqual([0, 100, 200, 300]);
  });

  it("does not leave floating point noise in small steps", () => {
    expect(niceTicks(0, 0.5, 5)).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5]);
  });

  it("is the value itself when there is no range", () => {
    expect(niceTicks(70, 70, 4)).toEqual([70]);
  });
});

describe("linePath", () => {
  it("draws a line through the points in order", () => {
    expect(
      linePath([
        { x: 0, y: 10 },
        { x: 50, y: 20 },
        { x: 100, y: 5 },
      ])
    ).toBe("M 0 10 L 50 20 L 100 5");
  });

  it("rounds to two decimals so the path stays short", () => {
    expect(linePath([{ x: 33.3333, y: 1.005 }, { x: 66.6666, y: 2 }])).toBe("M 33.33 1 L 66.67 2");
  });

  it("is just a start for one point and empty for none", () => {
    expect(linePath([{ x: 5, y: 5 }])).toBe("M 5 5");
    expect(linePath([])).toBe("");
  });
});

describe("nearestIndex", () => {
  const xs = [0, 50, 100];

  it("finds the closest position to where the finger is", () => {
    expect(nearestIndex(xs, 60)).toBe(1);
    expect(nearestIndex(xs, 80)).toBe(2);
  });

  it("clamps to the ends when the finger is outside the chart", () => {
    expect(nearestIndex(xs, -20)).toBe(0);
    expect(nearestIndex(xs, 500)).toBe(2);
  });

  it("takes the earlier one on a tie", () => {
    expect(nearestIndex(xs, 25)).toBe(0);
  });

  it("is -1 when there is nothing to find", () => {
    expect(nearestIndex([], 10)).toBe(-1);
  });
});

describe("roundedTopBar", () => {
  it("draws a bar with rounded top corners and a square base on the baseline", () => {
    expect(roundedTopBar(10, 100, 24, 50, 4)).toBe(
      "M 10 100 V 54 A 4 4 0 0 1 14 50 H 30 A 4 4 0 0 1 34 54 V 100 Z"
    );
  });

  it("rounds no more than the bar allows, so a short bar stays a bar", () => {
    expect(roundedTopBar(10, 100, 24, 2, 4)).toBe(
      "M 10 100 V 100 A 2 2 0 0 1 12 98 H 32 A 2 2 0 0 1 34 100 V 100 Z"
    );
    expect(roundedTopBar(10, 100, 6, 50, 4)).toBe(
      "M 10 100 V 53 A 3 3 0 0 1 13 50 H 13 A 3 3 0 0 1 16 53 V 100 Z"
    );
  });

  it("is empty for a bar with no height", () => {
    expect(roundedTopBar(10, 100, 24, 0, 4)).toBe("");
  });
});

describe("barLayout", () => {
  const gapsBetween = (bars: { x: number; width: number }[]) =>
    bars.slice(1).map((bar, index) => bar.x - (bars[index].x + bars[index].width));

  it("caps each bar at 24px and centres it in its slot", () => {
    const bars = barLayout(12, 320);
    const slot = 320 / 12;

    expect(bars).toHaveLength(12);
    expect(bars[0].width).toBe(24);
    expect(bars[0].x).toBeCloseTo((slot - 24) / 2, 5);
  });

  it("shrinks the bars to fit a narrow chart, always leaving 2px between them", () => {
    const bars = barLayout(12, 200);

    expect(bars[0].width).toBeCloseTo(200 / 12 - 2, 5);
    gapsBetween(bars).forEach((gap) => expect(gap).toBeGreaterThanOrEqual(2 - 1e-9));
  });

  it("leaves air between wide bars too", () => {
    gapsBetween(barLayout(12, 320)).forEach((gap) => expect(gap).toBeGreaterThanOrEqual(2));
  });

  it("never gives a negative width, even in a chart too small for its bars", () => {
    expect(barLayout(12, 10)[0].width).toBe(0);
  });

  it("is empty for no bars", () => {
    expect(barLayout(0, 320)).toEqual([]);
  });
});
