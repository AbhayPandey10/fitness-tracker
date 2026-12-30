import { addDays, type Day } from "@/lib/days";

export function formatDose({ sets, low, high, exercise }: { sets: number; low: number; high: number; exercise: { timed: boolean; perSide: boolean } }) {
  return { amount: `${sets} × ${low === high ? low : `${low}–${high}`}`, unit: `${exercise.timed ? "seconds" : "reps"}${exercise.perSide ? " each side" : ""}` };
}
export const effortText = (inReserve: number) => (inReserve <= 1 ? "Stop with 1 good rep left" : `Stop with ${inReserve} good reps left`);
export const restText = (seconds: number) => (seconds < 90 ? `${seconds} s` : seconds % 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds / 60} min`);

/** Which week of the plan a day falls in, kept within the plan. */
export function weekNumber(startsOn: Day, day: Day, weeks: number) {
  let week = 1;
  while (week < weeks && addDays(startsOn, week * 7) <= day) week++;
  return week;
}
