import { formatDay } from "@/lib/days";
import { stateText, streakText } from "./text";
import type { ProgressWeek, WorkoutState } from "./types";

/** In the same recess as the day's meals on Diet: what is filled is done. */
const look: Record<WorkoutState, string> = { done: "eaten", partial: "partial", active: "partial", planned: "later", open: "later", skipped: "skipped" };

/** The week in one look: how many workouts are done, and which days they are on. */
export function WeekHero({ week: { workouts, sets, streak } }: { week: ProgressWeek }) {
  const done = workouts.filter(({ state }) => state === "done" || state === "partial").length;
  const line = [sets.planned > 0 ? `${sets.done} of ${sets.planned} sets` : sets.done > 0 ? `${sets.done} sets` : null, streakText(streak)].filter(Boolean).join(", ");
  return (
    <section aria-labelledby="week" className="px-1.5">
      <h2 id="week" className="text-note font-medium tracking-normal text-mute">This week</h2>
      {workouts.length ? (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3 font-semibold tracking-[-0.05em]"><span className="text-display tabular-nums">{done}</span><span className="text-[1.625rem] leading-tight tracking-[-0.04em]">of {workouts.length} {workouts.length === 1 ? "workout" : "workouts"}</span></p>
          <p className="day-bar mt-4">
            <span className="sr-only">{workouts.map(({ day, title, state }) => `${formatDay(day, { weekday: "long" })}: ${title}, ${stateText[state].toLowerCase()}`).join(". ")}</span>
            {workouts.map(({ key, logId, day, state }) => <span key={logId ?? key} aria-hidden="true" className="day-part" data-state={look[state]}><span className="day-name" data-length="short"><span>{formatDay(day, { weekday: "short" })}</span><span>{formatDay(day, { weekday: "narrow" })}</span></span></span>)}
          </p>
        </>
      ) : <p className="mt-1.5 text-[1.625rem] font-semibold leading-tight tracking-[-0.04em]">Nothing planned</p>}
      {line && <p className="mt-3 text-mute">{line}</p>}
    </section>
  );
}
