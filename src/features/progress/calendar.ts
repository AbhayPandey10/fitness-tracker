import { addDays, type Day } from "@/lib/days";
import type { Status } from "@/features/workout/types";
import type { CalendarEntry, WorkoutState } from "./types";

export type PlannedDay = { key: string; day: Day; title: string; recovery: boolean };
export type LoggedDay = { id: string; key: string | null; day: Day; title: string; status: Status };

const STATE: Record<Status, WorkoutState> = { completed: "done", partial: "partial", active: "active", skipped: "skipped" };
const RANK: Record<Status, number> = { completed: 3, partial: 2, active: 1, skipped: 0 };
export const isFinished = (status: Status) => status === "completed" || status === "partial";

/** The most complete log for each planned workout. */
export function bestLogs(logs: readonly LoggedDay[]) {
  const best = new Map<string, LoggedDay>();
  for (const log of logs) if (log.key && (!best.has(log.key) || RANK[log.status] > RANK[best.get(log.key)!.status])) best.set(log.key, log);
  return best;
}

/** What happened and what is planned between two days. A workout done on another day is shown on the day it was done. */
export function entriesBetween(planned: readonly PlannedDay[], logs: readonly LoggedDay[], from: Day, to: Day, today: Day): CalendarEntry[] {
  const best = bestLogs(logs);
  const entries = planned.map(({ key, day, title, recovery }): CalendarEntry => {
    const log = best.get(key);
    if (!log) return { state: day < today ? "open" : "planned", title, day, plannedFor: null, logId: null, key, recovery };
    // Skipping has no day of its own.
    const on = log.status === "skipped" ? day : log.day;
    return { state: STATE[log.status], title: log.title, day: on, plannedFor: on === day ? null : day, logId: log.id, key, recovery };
  });
  const keys = new Set(planned.map(({ key }) => key));
  const others = logs.filter((log) => log.status !== "skipped" && (!log.key || (!keys.has(log.key) && best.get(log.key) === log)));
  entries.push(...others.map((log): CalendarEntry => ({ state: STATE[log.status], title: log.title, day: log.day, plannedFor: null, logId: log.id, key: null, recovery: false })));
  return entries.filter(({ day }) => day >= from && day <= to).sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

export const monthRange = (month: string): [Day, Day] => {
  const first = `${month}-01`;
  return [first, addDays(`${addDays(first, 31).slice(0, 7)}-01`, -1)];
};
