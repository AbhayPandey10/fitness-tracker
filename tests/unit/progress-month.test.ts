import { expect, it } from "vitest";
import { gridOf, shiftMonth } from "@/features/progress/month-grid";

it("moves over the end of a year", () => expect([shiftMonth("2027-01", -1), shiftMonth("2026-12", 1), shiftMonth("2027-03", -15)]).toEqual(["2026-12", "2027-01", "2025-12"]));
it.each([["2027-01", 31, 4], ["2027-02", 28, 0], ["2028-02", 29, 1], ["2026-11", 30, 6]])("lays out %s in whole weeks", (month, length, empty) => {
  const grid = gridOf(month);
  expect(grid.length % 7).toBe(0);
  expect(grid.filter(Boolean)).toHaveLength(length);
  expect(grid.findIndex(Boolean)).toBe(empty);
  expect(grid[empty]).toBe(`${month}-01`);
});
