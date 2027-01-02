import { addDays, weekOf, type Day } from "@/lib/days";

/** "2027-01" */
export type Month = string;
export const monthOf = (day: Day): Month => day.slice(0, 7);
export function shiftMonth(month: Month, by: number): Month {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const date = new Date(Date.UTC(year, number - 1 + by, 1));
  return date.toISOString().slice(0, 7);
}
/** Whole weeks, Monday first. Days of other months are null, so the month keeps its own shape. */
export function gridOf(month: Month): (Day | null)[] {
  const days: (Day | null)[] = [];
  for (let monday = weekOf(`${month}-01`)[0]!; monday < `${shiftMonth(month, 1)}-01`; monday = addDays(monday, 7)) days.push(...weekOf(monday).map((day) => (monthOf(day) === month ? day : null)));
  return days;
}
