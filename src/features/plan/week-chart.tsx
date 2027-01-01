import Link from "next/link";
import type { PlanView } from "./queries";

type Props = { plan: Pick<PlanView, "weeks" | "phases">; selected?: number; grow?: boolean };

/** Sets in each of the 12 weeks. On the plan screen each phase is a link, so the chart is also the way around the plan. */
export function WeekChart({ plan, selected, grow = false }: Props) {
  const most = Math.max(...plan.weeks.map((week) => week.sets), 1);
  return (
    <figure>
      <figcaption className="sr-only">Sets planned for each week</figcaption>
      <div className="grid grid-cols-3 gap-3">
        {plan.phases.map((phase) => {
          const weeks = plan.weeks.filter((week) => week.number >= phase.firstWeek && week.number <= phase.lastWeek);
          const current = selected !== undefined && selected >= phase.firstWeek && selected <= phase.lastWeek;
          const bars = (
            <>
              <ol className="flex h-28 items-end gap-1">
                {weeks.map((week) => {
                  const on = selected === undefined || week.number === selected;
                  return (
                    <li key={week.number} className="flex h-full grow basis-0 flex-col items-center justify-end">
                      <span className="sr-only">Week {week.number}: {week.sets} sets{week.recovery ? ", recovery week" : ""}</span>
                      {week.number === selected && <span aria-hidden="true" className="pb-1 text-sm font-semibold tabular-nums">{week.sets}</span>}
                      <span aria-hidden="true" title={`Week ${week.number}: ${week.sets} sets`} className={`shift block w-full max-w-5 rounded-t ${on ? "bg-action" : "bg-(--bar-rest)"} ${grow ? "bar-grow" : ""}`} style={{ height: `${(week.sets / most) * 78}%`, animationDelay: `${week.number * 45}ms` }} />
                    </li>
                  );
                })}
              </ol>
              <span className={`shift mt-2 block border-t border-hair pt-2 text-left ${current || selected === undefined ? "font-semibold" : "text-mute"}`}>
                {phase.name}
                <span className="block text-note font-normal text-mute">{phase.firstWeek} to {phase.lastWeek}</span>
              </span>
            </>
          );
          return selected === undefined ? <div key={phase.id}>{bars}</div> : (
            <Link key={phase.id} href={{ pathname: "/plan", query: { week: phase.firstWeek } }} scroll={false} aria-label={`${phase.name}, weeks ${phase.firstWeek} to ${phase.lastWeek}`} aria-current={current ? "true" : undefined} className="press block rounded-xl">{bars}</Link>
          );
        })}
      </div>
    </figure>
  );
}
