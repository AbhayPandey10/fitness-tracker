"use client";
import { useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Drum } from "@/features/workout/drum";
import { formatDay } from "@/lib/days";
import { toKg, toShown, unitName, type Units } from "@/lib/units";
import { logWeight } from "./actions";
import { Problem, useSave } from "./use-save";
import type { DietDay } from "./view";

/** What the app can plan for, in kg. */
const [LEAST, MOST] = [30, 300];
/** A bigger change than this since last time is more likely a slip than a real weight. */
const SLIP = 0.08;

export function WeightRow({ today, weight, units }: { today: string; weight: DietDay["weight"]; units: Units }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState<number | null>(null);
  const [asking, setAsking] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  const { busy, error, save, clear } = useSave();
  const body = useRef<HTMLDivElement>(null);
  const known = weight && `${toShown(weight.kg, units)} ${unitName(units)}`;
  const change = weight && value ? Math.round((value - toShown(weight.kg, units)) * 10) / 10 : 0;
  const type = (next: number | null) => { clear(); setWrong(null); setValue(next); };
  /** An impossible weight is only said to be wrong. Asking whether it is right would be odd. */
  const check = () => {
    const kg = toKg(value!, units);
    if (kg < LEAST || kg > MOST) return setWrong(`Enter ${Math.ceil(toShown(LEAST, units))} to ${Math.floor(toShown(MOST, units))} ${unitName(units)}.`);
    if (weight && Math.abs(change) > toShown(weight.kg, units) * SLIP) return setAsking(true);
    store();
  };
  const store = () => save(() => logWeight(toKg(value!, units), today), () => setOpen(false));
  return (
    <>
      <button type="button" onClick={() => { clear(); setAsking(false); setWrong(null); setValue(weight ? toShown(weight.kg, units) : units === "IMPERIAL" ? 150 : 65); setOpen(true); }} className="press flex min-h-16 w-full items-center gap-4 py-2.5 text-left">
        <span className="grow"><span className="block font-semibold">Weight</span><span className="block text-note text-mute">{weight ? `${known}, ${weight.day === today ? "logged today" : formatDay(weight.day, { day: "numeric", month: "long" })}` : "Not logged yet"}</span></span>
        <Icon name={weight?.day === today ? "back" : "plus"} className={`size-5 shrink-0 text-mute ${weight?.day === today ? "rotate-180" : ""}`} />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Today's weight">
        <div ref={body}>
        {asking ? (
          <div role="alert" className="step-on">
            <p className="text-pretty">That&apos;s {Math.abs(change)} {unitName(units)} {change > 0 ? "more" : "less"} than last time. Is {value}&nbsp;{unitName(units)} right?</p>
            <button type="button" autoFocus onClick={() => { clear(); setAsking(false); requestAnimationFrame(() => body.current?.querySelector("input")?.focus()); }} className="pill-quiet press mt-5 w-full">Change it</button>
            <button type="button" disabled={busy} aria-busy={busy} onClick={store} className="pill press mt-3 disabled:opacity-60">Yes, save it</button>
          </div>
        ) : (<>
        <Drum label="weight" decimal most={999} value={value} onChange={type} step={(now, by) => Math.max(0, Math.round(((now ?? 0) + by * 0.1) * 10) / 10)} note={`${unitName(units)}${weight ? `, last time ${toShown(weight.kg, units)}` : ""}`} />
        <button type="button" disabled={busy || !value} aria-busy={busy} onClick={check} className="pill press mt-4 disabled:opacity-60">Save weight</button>
        </>)}
        <Problem>{wrong ?? error}</Problem>
        </div>
        <p className="mt-4 text-note text-mute">Mornings, a few times a week, work best. Single days jump around, so only the trend over two weeks or more is used to check your targets.</p>
      </Sheet>
    </>
  );
}
