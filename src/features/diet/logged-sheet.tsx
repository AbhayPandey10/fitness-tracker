"use client";
import Link from "next/link";
import { useState } from "react";
import { Drum } from "@/features/workout/drum";
import { Facts } from "./facts";
import { changeLog, changeOut, removeLog } from "./actions";
import { scaled } from "./format";
import { Portion } from "./portion-picker";
import { Problem, useSave } from "./use-save";
import type { DayLog, DaySlot, RemovedLog } from "./view";

/** What was logged for a meal time, to correct or remove. */
export function LoggedSheet({ day, entry, onChanged, onRemoved, onFood }: { day: string; entry: DaySlot; onChanged: (name: string) => void; onRemoved: (id: string, log: RemovedLog) => void; onFood: () => void }) {
  return (
    <div>
      <ul className="grid gap-6">
        {entry.logs.map((log) => <Entry key={log.id} day={day} log={log} onSaved={() => onChanged(log.name)} onRemoved={(exact) => onRemoved(log.id, exact ?? log)} />)}
      </ul>
      <button type="button" onClick={onFood} className="pill-quiet press mt-6 w-full">Add to {entry.slot.name.toLowerCase()}</button>
    </div>
  );
}

function Entry({ day, log, onSaved, onRemoved }: { day: string; log: DayLog; onSaved: () => void; onRemoved: (exact?: RemovedLog) => void }) {
  // A meal out has no weight, only a guess at its energy.
  const out = log.status === "out";
  const size = out ? Math.round(log.nutrients.kcal) : log.amount;
  const [amount, setAmount] = useState(size);
  const { busy, error, save, clear } = useSave();
  const change = (value: number | null) => { clear(); setAmount(value ?? size); };
  const skipped = log.status === "skipped";
  const shown = amount !== null && size ? scaled(log.nutrients, amount / size) : log.nutrients;
  return (
    <li className="border-b border-hair pb-5 last:border-0 last:pb-0">
      <h3 className="mb-3 text-title">{skipped ? "You skipped this one" : log.name}</h3>
      {!skipped && <Facts kcal={shown.kcal} protein={shown.protein} />}
      {log.portion && amount !== null && <div className="mt-4"><Portion {...log.portion} value={amount} onChange={change} disabled={busy} /></div>}
      {!log.portion && !out && amount !== null && <div className="mt-4"><Drum label="grams" note="grams" most={3000} value={amount} onChange={change} step={(value, by) => Math.max(5, Math.round(((value ?? 0) + by * 10) / 5) * 5)} /></div>}
      {out && <div className="mt-4"><Drum label="energy" note="kcal, as close as you know" most={5000} value={amount} onChange={change} step={(value, by) => Math.max(0, Math.min(5000, Math.round(((value ?? 0) + by * 50) / 50) * 50))} /></div>}
      {amount !== null && amount !== size && <button type="button" onClick={() => save(() => (out ? changeOut(log.id, amount) : changeLog(log.id, amount)), onSaved)} disabled={busy} aria-busy={busy} className="pill press mt-4 aria-busy:opacity-60">Save change</button>}
      <Problem>{error}</Problem>
      <div className="mt-1.5 flex flex-wrap justify-between gap-3 text-note font-medium">
        {log.mealId ? <Link href={`/diet/meal/${log.mealId}?portion=${amount ?? 1}&day=${day}`} className="press flex min-h-11 min-w-11 items-center">Recipe</Link> : <span />}
        <button type="button" onClick={() => save(() => removeLog(log.id), (_id, exact) => onRemoved(exact))} disabled={busy} className="press min-h-11 min-w-11 text-mute">{skipped ? "I didn't skip it" : "Remove"}</button>
      </div>
    </li>
  );
}
