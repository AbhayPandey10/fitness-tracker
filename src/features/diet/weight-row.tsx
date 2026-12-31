"use client";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Drum } from "@/features/workout/drum";
import { formatDay } from "@/lib/days";
import { toKg, toShown, unitName, type Units } from "@/lib/units";
import { logWeight } from "./actions";
import { Problem, useSave } from "./use-save";
import type { DietDay } from "./view";

/** A bigger change than this since last time is more likely a slip than a real weight. */
const SLIP = 0.08;

export function WeightRow({ today, weight, units }: { today: string; weight: DietDay["weight"]; units: Units }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const { busy, error, save, clear } = useSave();
  const known = weight && `${toShown(weight.kg, units)} ${unitName(units)}`;
  const change = weight && value ? Math.round((value - toShown(weight.kg, units)) * 10) / 10 : 0;
  const store = () => save(() => logWeight(toKg(value!, units), today), () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => { clear(); setAsking(false); setValue(weight ? toShown(weight.kg, units) : units === "IMPERIAL" ? 150 : 65); setOpen(true); }} className="press flex min-h-16 w-full items-center gap-4 py-2.5 text-left">
        <span className="grow"><span className="block font-semibold">Weight</span><span className="block text-note text-mute">{weight ? `${known}, ${weight.day === today ? "logged today" : formatDay(weight.day, { day: "numeric", month: "long" })}` : "Not logged yet"}</span></span>
        <Icon name="plus" className="size-5 shrink-0 text-mute" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Today's weight">
        {asking ? (
          <div role="alert">
            <p className="text-pretty">That&apos;s {Math.abs(change)} {unitName(units)} {change > 0 ? "more" : "less"} than last time. Is {value}&nbsp;{unitName(units)} right?</p>
            <button type="button" autoFocus onClick={() => { clear(); setAsking(false); }} className="pill-quiet press mt-5 w-full">Change it</button>
            <button type="button" disabled={busy} aria-busy={busy} onClick={store} className="pill press mt-3 disabled:opacity-60">Yes, save it</button>
          </div>
        ) : (<>
        <Drum label="weight" decimal most={units === "IMPERIAL" ? 660 : 300} value={value} onChange={setValue} step={(now, by) => Math.max(0, Math.round(((now ?? 0) + by * 0.1) * 10) / 10)} note={`${unitName(units)}${weight ? `, last time ${toShown(weight.kg, units)}` : ""}`} />
        <button type="button" disabled={busy || !value} aria-busy={busy} onClick={() => (weight && Math.abs(change) > toShown(weight.kg, units) * SLIP ? setAsking(true) : store())} className="pill press mt-4 disabled:opacity-60">Save weight</button>
        </>)}
        <Problem>{error}</Problem>
        <p className="mt-4 text-note text-mute">Mornings, a few times a week, work best. Single days jump around, so only the trend over two weeks or more is used to check your targets.</p>
      </Sheet>
    </>
  );
}
