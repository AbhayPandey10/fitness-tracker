import Link from "next/link";
import { Icon } from "@/components/icons";
import { Count } from "./count";
import { DayBar, type Chosen } from "./day-bar";
import { whole } from "./format";
import type { DietDay } from "./view";

const MACROS = ["protein", "carbs", "fat", "fibre"] as const;

/** What is left of the day: energy first, then the rest as quiet numbers. Phones get the compact form, so the next meal stays in view. */
export function DaySummary({ data, today, chosen }: { data: DietDay; today: boolean; chosen: Chosen }) {
  const { targets, eaten } = data;
  const left = Math.round(targets.kcal - eaten.kcal);
  const over = left < 0;
  // A small difference is well inside how exact food numbers are.
  const close = Math.abs(left) <= targets.kcal * 0.05;
  const far = -left > targets.kcal * 0.15;
  return (
    <section className="card p-[min(1.375rem,7vw)] snug:py-4 short:py-3">
      <div className="flex flex-wrap-reverse items-start gap-x-2">
        <h2 className="flex grow basis-32 flex-col tracking-[-0.011em] snug:flex-row snug:flex-wrap snug:items-baseline snug:gap-x-2">
          <span className="text-display font-semibold tracking-[-0.055em] snug:text-[2.75rem] snug:leading-none short:text-[2.125rem]"><Count value={today ? Math.abs(left) : eaten.kcal} /></span>{" "}
          <span className="mt-1.5 text-body font-normal text-mute snug:mt-0 snug:text-note">{today ? `kcal ${over ? "over" : "left of"} ${whole(targets.kcal)}` : `kcal eaten of ${whole(targets.kcal)}`}</span>
        </h2>
        <Link href="/diet/targets" aria-label="How your targets are worked out" className="press -mr-2.5 -mt-1.5 ml-auto grid size-11 shrink-0 place-items-center rounded-full text-mute snug:-my-1 short:-my-2"><Icon name="info" className="size-[1.375rem]" /></Link>
      </div>
      <div className="mt-4 snug:mt-3 short:mt-2"><DayBar slots={data.slots} target={targets.kcal} chosen={chosen} /></div>
      <div className="mt-4 flex flex-wrap items-start justify-between gap-x-3 gap-y-2 snug:mt-3 short:mt-2 max-[359px]:gap-x-2">
        <p aria-hidden="true" className="pt-1 text-note text-mute">{today ? "Left" : "Eaten"}</p>
        <dl className="contents">
          {MACROS.map((key) => {
            const rest = Math.round(targets[key] - eaten[key]);
            const enough = rest <= 0 && (key === "protein" || key === "fibre");
            const above = today && !enough && rest < 0;
            return (
              <div key={key} className="flex flex-col tall:grow">
                <dt className="order-2 mt-0.5 whitespace-nowrap text-note leading-tight text-mute">{key}{above ? " over" : <span className="sr-only">{!today ? " eaten" : enough ? "" : " left"}</span>}</dt>
                <dd className="order-1 whitespace-nowrap text-xl font-semibold leading-tight tracking-[-0.03em]">{!today ? <><Count value={eaten[key]} /> g</> : enough ? "Done" : <><Count value={Math.abs(rest)} /> g</>}</dd>
                <dd aria-hidden="true" className="order-3 mt-2 hidden h-1 overflow-hidden rounded-full bg-well tall:block"><span className="block h-full rounded-full bg-ink transition-[width] duration-600 ease-settle" style={{ width: `${Math.min(100, (eaten[key] / targets[key]) * 100)}%` }} /></dd>
              </div>
            );
          })}
        </dl>
      </div>
      {today && over && <p className="mt-4 text-note text-mute snug:mt-3">{close ? "That is as good as on target. Food numbers are estimates." : far ? "Some days are bigger, and one day changes very little. Eat your next meal as usual, and tomorrow starts fresh." : "A little over is normal. Your next meal stays a proper meal."}</p>}
    </section>
  );
}
