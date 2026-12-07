/**
 * The geometry behind the charts, with no React in it: scales, axis ticks, the
 * line's path and where the bars go. Kept as plain functions so they can be
 * tested without drawing anything.
 */

export type Point = { x: number; y: number };

/** Mark limits from the data-viz rules: bars at most 24px thick, 2px of air between neighbours. */
export const BAR_MAX_WIDTH = 24;
export const BAR_GAP = 2;

/** Maps a value of the domain onto the range. A domain of a single value lands in the middle. */
export function linearScale(
  domain: [number, number],
  range: [number, number]
): (value: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  if (d0 === d1) return () => (r0 + r1) / 2;
  return (value) => r0 + ((value - d0) / (d1 - d0)) * (r1 - r0);
}

// 0.1 * 3 is 0.30000000000000004; ten decimals is far below anything an axis shows.
const clean = (value: number) => Math.round(value * 1e10) / 1e10;

/**
 * Round tick values (steps of 1, 2 or 5 times a power of ten) that cover
 * [min, max], about `count` of them. A flat range has the one tick.
 */
export function niceTicks(min: number, max: number, count: number): number[] {
  if (min === max) return [min];

  const rough = (max - min) / count;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const normalized = rough / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;

  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  return Array.from({ length: last - first + 1 }, (_, index) => clean((first + index) * step));
}

const round2 = (value: number) => Math.round(value * 100) / 100;

/** An SVG path through the points, in order. */
export function linePath(points: Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${round2(point.x)} ${round2(point.y)}`)
    .join(" ");
}

/**
 * A bar standing on `baseline` with rounded top corners and a square base, as an
 * SVG path. The rounding is limited to what the bar can hold, so a short or thin
 * bar stays a bar; a bar with no height has no path.
 */
export function roundedTopBar(
  x: number,
  baseline: number,
  width: number,
  height: number,
  radius: number
): string {
  if (height <= 0) return "";
  const r = Math.min(radius, width / 2, height);
  const top = baseline - height;
  const right = x + width;
  return [
    `M ${round2(x)} ${round2(baseline)}`,
    `V ${round2(top + r)}`,
    `A ${round2(r)} ${round2(r)} 0 0 1 ${round2(x + r)} ${round2(top)}`,
    `H ${round2(right - r)}`,
    `A ${round2(r)} ${round2(r)} 0 0 1 ${round2(right)} ${round2(top + r)}`,
    `V ${round2(baseline)}`,
    "Z",
  ].join(" ");
}

/** Index of the position closest to x (the earlier one on a tie); -1 when there are none. */
export function nearestIndex(xs: number[], x: number): number {
  let nearest = -1;
  xs.forEach((value, index) => {
    if (nearest === -1 || Math.abs(value - x) < Math.abs(xs[nearest] - x)) nearest = index;
  });
  return nearest;
}

/** Where `count` bars go in a chart `width` wide: equal slots, each bar centred in its own. */
export function barLayout(count: number, width: number): { x: number; width: number }[] {
  const slot = width / count;
  const barWidth = Math.max(0, Math.min(BAR_MAX_WIDTH, slot - BAR_GAP));
  return Array.from({ length: count }, (_, index) => ({
    x: index * slot + (slot - barWidth) / 2,
    width: barWidth,
  }));
}
