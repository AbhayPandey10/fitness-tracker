"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Message, Swap } from "@/components/collapse";
import { Details } from "@/components/details";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { Drum } from "@/features/workout/drum";
import { formatDay, type Day } from "@/lib/days";
import { readNumber } from "@/lib/number";
import { toKg, toShown, unitName, type Units } from "@/lib/units";
import { deleteMeasurement, saveMeasurement } from "./actions";
import { lengthCm, lengthShown, lengthUnit } from "./body-units";
import { NumberField } from "./number-field";
import type { BodyEntry, Reply } from "./types";

const LOST = "Not saved. Check your connection, then try again.";

/** Logs a day's weight, waist and body fat, or corrects one that is there. */
export function EntrySheet({ open, onClose, entry, day, others, last, today, units }: { open: boolean; onClose: () => void; entry: BodyEntry | null; /** The day it starts on */ day: Day; others: BodyEntry[]; /** The newest weight in kg, where the drum starts */ last: number | null; today: Day; units: Units }) {
  return <Sheet open={open} onClose={onClose} title={entry ? formatDay(entry.day, { weekday: "long", day: "numeric", month: "long" }) : "Log your weight"}><Form entry={entry} start={day} others={others} last={last} today={today} units={units} onDone={onClose} /></Sheet>;
}

function Form({ entry, start: startDay, others, last, today, units, onDone }: { entry: BodyEntry | null; start: Day; others: BodyEntry[]; last: number | null; today: Day; units: Units; onDone: () => void }) {
  const router = useRouter();
  const start = entry ? entry.weightKg : last ?? 65;
  const [weight, setWeight] = useState(start === null ? null : toShown(start, units));
  const [day, setDay] = useState(startDay);
  const [waist, setWaist] = useState(entry?.waistCm == null ? "" : String(lengthShown(entry.waistCm, units)));
  const [fat, setFat] = useState(entry?.bodyFatPct == null ? "" : String(entry.bodyFatPct));
  const [question, setQuestion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, run] = useTransition();
  const taken = day !== entry?.day && others.some((other) => other.day === day);
  const clear = () => { setError(null); setQuestion(null); };

  const save = (certain = false) => {
    const [waistNumber, fatNumber] = [readNumber(waist), readNumber(fat)];
    if (Number.isNaN(waistNumber) || Number.isNaN(fatNumber)) return setError("Use numbers only.");
    // In a new entry an empty field says nothing. In an old one it clears what was there.
    const empty = entry ? null : undefined;
    run(async () => {
      clear();
      const reply: Reply | null = await saveMeasurement({ day, weightKg: weight ? toKg(weight, units) : empty, waistCm: waistNumber ? lengthCm(waistNumber, units) : empty, bodyFatPct: fatNumber ?? empty, ...(certain && { sure: true }) }).catch(() => null);
      if (reply && !reply.ok && reply.ask) return setQuestion(reply.note);
      if (!reply?.ok) return setError(reply?.note ?? LOST);
      if (entry && entry.day !== day) await deleteMeasurement(entry.day).catch(() => null);
      router.refresh();
      onDone();
    });
  };
  const remove = () => run(async () => {
    clear();
    const reply = await deleteMeasurement(entry!.day).catch(() => null);
    if (!reply?.ok) { setSure(false); return setError(reply?.note ?? LOST); }
    router.refresh();
    onDone();
  });

  if (question) {
    return (
      <div role="alert" className="arrive">
        <p className="text-pretty">{question}</p>
        <button type="button" autoFocus onClick={clear} className="pill-quiet press mt-5 w-full">Change it</button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => save(true)} className="pill press mt-3 disabled:opacity-60">Yes, save it</button>
      </div>
    );
  }
  return (
    <>
      <Drum label="weight" decimal most={999} value={weight} onChange={(value) => { clear(); setWeight(value); }} step={(now, by) => Math.max(0, Math.round(((now ?? 0) + by * 0.1) * 10) / 10)} note={`${unitName(units)}${!entry && last ? `, last time ${toShown(last, units)}` : ""}`} />
      <Details className="mt-3" open={!!(waist || fat)} summaryClass="min-h-12 gap-2 font-semibold" summary={<>Waist and body fat<Icon name="back" className="turn size-4 -rotate-90" /></>}>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-3 px-0.5 pb-3">
          <NumberField label="Waist" unit={lengthUnit(units)} value={waist} onChange={(value) => { clear(); setWaist(value); }} />
          <NumberField label="Body fat" unit="%" value={fat} onChange={(value) => { clear(); setFat(value); }} />
        </div>
        <p className="pb-3 text-note text-mute">Both are optional. Measure your waist at the navel, relaxed.</p>
      </Details>
      <label className="mt-1 flex min-h-14 items-center justify-between gap-4"><span className="font-semibold">Day</span><input type="date" required value={day} max={today} onChange={(event) => { clear(); if (event.target.value) setDay(event.target.value); }} className="field w-auto px-3.5" /></label>
      <Message role="status" className="pb-1 text-note text-mute">{taken && "That day already has an entry. Saving replaces its numbers."}</Message>
      <button type="button" disabled={busy || (!entry && !weight && !waist && !fat)} aria-busy={busy} onClick={() => save()} className="pill press mt-4 disabled:opacity-60">Save</button>
      <Message role="alert" className="pt-3 text-note text-danger">{error}</Message>
      {entry && <button type="button" disabled={busy} className="press mt-2 min-h-12 w-full font-semibold text-danger" onClick={() => (sure ? remove() : setSure(true))}><Swap id={`${sure}`}>{sure ? "Tap again to delete" : "Delete this entry"}</Swap></button>}
    </>
  );
}
