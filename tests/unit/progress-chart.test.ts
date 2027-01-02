import { describe, expect, it } from "vitest";
import { nearest, place, scaleFor, stretches } from "@/features/progress/chart-math";

const at = (day: string, value = 0) => ({ day, value });

describe("scaleFor", () => {
  it.each([[[64, 64.3, 65.1], 3], [[58], 3], [[100, 100], 5], [[8, 9, 10], 4], [[2, 180], 5], [[0], 2], [[62.5, 62.6], 1]])("holds every value of %j between round ticks", (values, least) => {
    const { min, max, ticks } = scaleFor(values, least);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(min).toBeLessThanOrEqual(Math.min(...values));
    expect(max).toBeGreaterThanOrEqual(Math.max(...values));
    expect(max - min).toBeGreaterThanOrEqual(least);
    expect([ticks[0], ticks.at(-1)]).toEqual([min, max]);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    expect(ticks.length).toBeLessThanOrEqual(6);
  });
  it("keeps a change of 200 g small", () => {
    const scale = scaleFor([64, 64.2], 3);
    const [a, b] = place([at("2027-01-01", 64), at("2027-01-02", 64.2)], scale);
    expect(a!.y - b!.y).toBeLessThan(8);
  });
});

describe("place", () => {
  const scale = { min: 0, max: 10 };
  it("puts one point in the middle", () => expect(place([at("2027-01-01", 5)], scale)).toEqual([{ x: 50, y: 50 }]));
  it("keeps time to scale", () => expect(place([at("2027-01-01"), at("2027-01-02"), at("2027-01-11", 10)], scale).map(({ x }) => x)).toEqual([0, 10, 100]));
  it("has nothing to place without points", () => expect(place([], scale)).toEqual([]));
});

it("breaks the line over a long gap only", () => {
  const points = ["2027-01-01", "2027-01-15", "2027-03-01", "2027-03-02"].map((day) => at(day));
  expect(stretches(points, 21).map((part) => part.length)).toEqual([2, 2]);
  expect(stretches([], 21)).toEqual([]);
});

it("finds the nearest point", () => {
  const spots = [{ x: 0 }, { x: 10 }, { x: 100 }];
  expect([nearest(spots, -5), nearest(spots, 6), nearest(spots, 54), nearest(spots, 56)]).toEqual([0, 1, 1, 2]);
});
