"use client";
import { useState } from "react";
import { Swap } from "@/components/collapse";
import { Details } from "@/components/details";
import { Icon } from "@/components/icons";
import { addDays, formatDay, type Day } from "@/lib/days";
import { MuscleRows } from "./muscle-rows";
import type { WeekSets } from "./types";

const FEW = 6;
const short = (day: Day) => formatDay(day, { day: "numeric", month: "short" });

/** The last weeks as bars. The chosen one shows its muscles below, so the chart is also the way around it. */
export function MuscleWeeks({ weeks }: { weeks: WeekSets[] }) {
  const [at, setAt] = useState(weeks.length - 1);
  const week = weeks[at]!;
  const tallest = Math.max(...weeks.map(({ done, planned }) => Math.max(done, planned)), 1);
  const most = Math.max(...weeks.flatMap(({ groups }) => groups.map(({ done, planned }) => Math.max(done, planned))), 1);
  const name = at === weeks.length - 1 ? "This week" : at === weeks.length - 2 ? "Last week" : `${short(week.start)} to ${short(addDays(week.start, 6))}`;
  const rows = week.groups.filter(({ done, planned }) => done || planned).sort((a, b) => b.planned - a.planned || b.done - a.done);
  return (
    <>
      {weeks.length > 1 && (
        <div role="group" aria-label="Choose a week" className="-mx-1.5 mb-5 flex">
          {weeks.map(({ start, done, planned }, index) => (
            <button key={start} type="button" aria-pressed={index === at} onClick={() => setAt(index)} aria-label={`Week of ${formatDay(start, { day: "numeric", month: "long" })}: ${done}${planned ? ` of ${planned}` : ""} sets`} className="press flex h-28 grow basis-0 flex-col items-center justify-end px-[3px]">
              <span aria-hidden="true" className={`pb-1 text-sm font-semibold tabular-nums ${index === at ? "" : "invisible"}`}>{done}</span>
              <span aria-hidden="true" className="relative block w-full max-w-7" style={{ height: `${(Math.max(done, planned) / tallest) * 74 + 2}%` }}>
                {planned > 0 && <span className="absolute inset-x-0 bottom-0 rounded-t-md bg-well shadow-[inset_0_0_0_1px_var(--hair)]" style={{ height: `${(planned / Math.max(done, planned)) * 100}%` }} />}
                <span className={`shift absolute inset-x-0 bottom-0 min-h-[3px] rounded-t-md ${index === at ? "bg-action" : "bg-(--bar-rest)"}`} style={{ height: `${(done / Math.max(done, planned, 1)) * 100}%` }} />
              </span>
            </button>
          ))}
        </div>
      )}
      <div aria-live="polite">
        <Swap as="div" id={week.start}>
          <p className="mb-4 text-note text-mute">{name}: {week.done}{week.planned > 0 && ` of ${week.planned}`} sets</p>
          {rows.length ? <MuscleRows rows={rows.slice(0, FEW)} most={most} /> : <p>No sets this week.</p>}
          {rows.length > FEW && <Details className="mt-2" summaryClass="min-h-12 gap-2 font-semibold" summary={<>{rows.length - FEW} more<Icon name="back" className="turn size-4 -rotate-90" /></>}><div className="pt-2"><MuscleRows rows={rows.slice(FEW)} most={most} /></div></Details>}
        </Swap>
      </div>
    </>
  );
}
