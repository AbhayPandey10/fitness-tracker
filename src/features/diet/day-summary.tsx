import Link from "next/link";
import { Icon } from "@/components/icons";
import { Count } from "./count";
import { DayBar } from "./day-bar";
import { whole } from "./format";
import type { DietDay } from "./view";

const MACROS = ["protein", "carbs", "fat", "fibre"] as const;

/** What is left of the day: energy first, then the rest as quiet numbers. */
export function DaySummary({ data, today, chosen }: { data: DietDay; today: boolean; chosen: { slot: string; kcal: number } | null }) {
  const { targets, eaten } = data;
  const left = Math.round(targets.kcal - eaten.kcal);
  const over = left < 0;
  // A small difference is well inside how exact food numbers are.
  const close = Math.abs(left) <= targets.kcal * 0.05;
  const far = -left > targets.kcal * 0.15;
  return (
    <section className="card p-[1.375rem]">
      <div className="flex items-start justify-between gap-3">
        <h2 className="tracking-[-0.011em]">
          <span className="block text-display font-semibold tracking-[-0.055em]"><Count value={today ? Math.abs(left) : eaten.kcal} /></span>{" "}
          <span className="mt-1.5 block text-body font-normal text-mute">{today ? `kcal ${over ? "over" : "left of"} ${whole(targets.kcal)}` : `kcal eaten of ${whole(targets.kcal)}`}</span>
        </h2>
        <Link href="/diet/targets" aria-label="How your targets are worked out" className="press -mr-1.5 -mt-1.5 grid size-11 shrink-0 place-items-center rounded-full text-mute"><Icon name="info" className="size-[1.375rem]" /></Link>
      </div>
      <div className="mt-4"><DayBar slots={data.slots} target={targets.kcal} chosen={chosen} /></div>
      <dl className="mt-4 grid grid-cols-4 gap-3">
        {MACROS.map((key) => {
          const rest = Math.round(targets[key] - eaten[key]);
          const enough = rest <= 0 && (key === "protein" || key === "fibre");
          return (
            <div key={key} className="flex flex-col">
              <dt className="order-2 mt-0.5 text-note text-mute">{key}<span className="sr-only">{!today ? " eaten" : enough ? "" : rest < 0 ? " over" : " left"}</span></dt>
              <dd className="order-1 whitespace-nowrap text-xl font-semibold tracking-[-0.03em]">
                {!today ? <><Count value={eaten[key]} /> g</> : enough ? "Done" : <>{rest < 0 && <span aria-hidden="true">+</span>}<Count value={Math.abs(rest)} /> g</>}
              </dd>
              <dd aria-hidden="true" className="order-3 mt-2 h-1 overflow-hidden rounded-full bg-well"><span className="block h-full rounded-full bg-ink transition-[width] duration-600 ease-settle" style={{ width: `${Math.min(100, (eaten[key] / targets[key]) * 100)}%` }} /></dd>
            </div>
          );
        })}
      </dl>
      {today && over && <p className="mt-4 text-note text-mute">{close ? "That is as good as on target. Food numbers are estimates." : far ? "Some days are bigger, and one day changes very little. Eat your next meal as usual, and tomorrow starts fresh." : "A little over is normal. Your next meal stays a proper meal."}</p>}
    </section>
  );
}
