"use client";
import { useOptimistic, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { addWater } from "./actions";
import { litres } from "./format";
import { Roll } from "./roll";
import { LOST, Problem } from "./use-save";

const GLASS = 250;

export function WaterCard({ day, ml, target }: { day: string; ml: number; target: number }) {
  const [, start] = useTransition();
  const [shown, add] = useOptimistic(ml, (now, by: number) => Math.max(0, now + by));
  const [error, setError] = useState<string | null>(null);
  const pour = (by: number) => start(async () => {
    add(by);
    setError(null);
    const reply = await addWater(by, day).catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) setError(reply.message);
  });
  return (
    <section className="card p-[min(1.375rem,7vw)]">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="text-title">Water</h2>
        <div className="flex shrink-0 items-center gap-1">
          {shown > 0 && <button type="button" onClick={() => pour(-GLASS)} aria-label="Take back 250 ml" className="press grid size-12 place-items-center rounded-full text-mute"><Icon name="minus" className="size-5" /></button>}
          <button type="button" onClick={() => pour(GLASS)} aria-label="Add 250 ml" className="pill-quiet press gap-1.5 pl-4"><Icon name="plus" className="size-5" />250 ml</button>
        </div>
      </div>
      <p aria-live="polite" className="mt-3 text-note tabular-nums text-mute"><span className="font-semibold text-ink"><Roll order={shown}>{litres(shown)}</Roll></span> of {litres(Math.round(target / 100) * 100)}</p>
      <div aria-hidden="true" className="mt-2.5 flex h-2.5 gap-[3px]">
        {Array.from({ length: Math.round(target / GLASS) }, (_, glass) => <span key={glass} className="grow basis-0 overflow-hidden bg-well first:rounded-l-full last:rounded-r-full"><span className={`block h-full origin-left bg-ink transition-transform duration-320 ease-settle ${shown >= (glass + 1) * GLASS ? "" : "scale-x-0"}`} /></span>)}
      </div>
      <Problem>{error}</Problem>
    </section>
  );
}
