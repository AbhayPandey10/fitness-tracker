import { isPaused, type Span } from "@/features/pause/pause";
import { addDays, weekOf, type Day } from "@/lib/days";
import { bestLogs, isFinished, type LoggedDay, type PlannedDay } from "./calendar";
import type { Streak } from "./types";

/** How long an earlier workout can still be caught up. Today offers it for as long. */
export const CATCH_UP_DAYS = 4;

/** This many weeks without a plan or a workout end a streak. */
const IDLE_WEEKS = 3;

/**
 * Weeks in a row. A week counts when something was done and no planned workout was left open.
 * Done on another day, moved, cut short and skipped are all fine. Only a workout nothing was said about ends the streak.
 * Recovery weeks and weeks that were only skipped never end it, and don't add to it either unless something was done.
 * A week or two without a plan is fine too. After three the streak is over, and the best one stays.
 * Nothing on a day the person was ill, hurt or away counts as left open, and weeks off in full are no weeks without a plan.
 */
export function streakOf(planned: readonly Omit<PlannedDay, "title">[], logs: readonly LoggedDay[], today: Day, pauses: readonly Span[] = []): Streak {
  const best = bestLogs(logs);
  const monday = (day: Day) => weekOf(day)[0]!;
  /** From one Monday to a later one */
  const idle = (from: Day, to: Day) => {
    let weeksOff = 0;
    if (pauses.length) for (let start = addDays(from, 7); start < to; start = addDays(start, 7)) if (weekOf(start).every((day) => isPaused(pauses, day))) weeksOff++;
    return to > addDays(from, (IDLE_WEEKS + weeksOff) * 7);
  };
  const keys = new Set(planned.map(({ key }) => key));
  const weeks = new Map<Day, { did: boolean; open: boolean; waiting: boolean }>();
  const week = (day: Day) => { const start = monday(day); if (!weeks.has(start)) weeks.set(start, { did: false, open: false, waiting: false }); return weeks.get(start)!; };
  for (const { key, day, recovery } of planned) {
    if (monday(day) > monday(today)) continue;
    const status = best.get(key)?.status;
    const one = week(day);
    if (status && isFinished(status)) one.did = true;
    else if (status !== "skipped" && !recovery && !isPaused(pauses, day)) {
      if (day >= addDays(today, -CATCH_UP_DAYS)) one.waiting = true;
      // A workout that was started is not one that was left.
      else if (!status) one.open = true;
    }
  }
  // Workouts outside the current plan, such as from an earlier one, count on the day they were done.
  for (const log of logs) if (isFinished(log.status) && log.day <= today && !(log.key && keys.has(log.key))) week(log.day).did = true;

  let [current, most] = [0, 0];
  let before: Day | undefined;
  for (const start of [...weeks.keys()].sort()) {
    if (before && idle(before, start)) current = 0;
    before = start;
    const { did, open, waiting } = weeks.get(start)!;
    if (open) current = 0;
    else if (did && !waiting) current++;
    most = Math.max(most, current);
  }
  if (before && idle(before, monday(today))) current = 0;
  const now = weeks.get(monday(today));
  return { current, best: most, thisWeek: Boolean(now && now.did && !now.open && !now.waiting) };
}
