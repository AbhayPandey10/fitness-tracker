import type { Day } from "@/lib/days";

export type Point = { day: Day; value: number };
const DAY_MS = 86_400_000;
export const dayNumber = (day: Day) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;
const clean = (value: number) => Math.round(value * 1e6) / 1e6;

/** Two to four round numbers that hold every value with a little air around them. Never below zero. */
export function scaleFor(values: readonly number[], least: number) {
  const low = Math.min(...values), high = Math.max(...values);
  // A flat line stays in the middle, and a small change never looks like a cliff.
  const room = Math.max(least, (high - low) * 1.15) / 2, middle = (low + high) / 2;
  const from = Math.max(0, middle - room), to = Math.max(middle + room, from + least);
  const raw = (to - from) / 3, power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((unit) => unit * power).find((unit) => unit >= raw - 1e-9)!;
  const first = Math.floor(from / step + 1e-6), last = Math.ceil(to / step - 1e-6);
  return { min: clean(first * step), max: clean(last * step), ticks: Array.from({ length: last - first + 1 }, (_, index) => clean((first + index) * step)) };
}

/** Where each point sits, in percent from the left and from the top. Time is to scale, so a break looks as long as it was. */
export function place(points: readonly Point[], scale: { min: number; max: number }, from = points[0]?.day, to = points.at(-1)?.day) {
  const start = from ? dayNumber(from) : 0, span = to ? dayNumber(to) - start : 0;
  return points.map(({ day, value }) => ({ x: clean(span ? ((dayNumber(day) - start) / span) * 100 : 50), y: clean(100 - ((value - scale.min) / (scale.max - scale.min)) * 100) }));
}

/** One line for each stretch without a long break. What happened in a break is not known, so nothing is drawn across it. */
export function stretches<T extends { day: Day }>(points: readonly T[], longest: number): T[][] {
  const parts: T[][] = [];
  for (const point of points) {
    const part = parts.at(-1);
    if (part && dayNumber(point.day) - dayNumber(part.at(-1)!.day) <= longest) part.push(point);
    else parts.push([point]);
  }
  return parts;
}

/** The point nearest to a place on the chart, in percent from the left. */
export const nearest = (spots: readonly { x: number }[], x: number) => spots.reduce((best, spot, index) => (Math.abs(spot.x - x) < Math.abs(spots[best]!.x - x) ? index : best), 0);
