"use client";
import Link from "next/link";
import { useState } from "react";
import { Drum } from "@/features/workout/drum";
import { Facts } from "./facts";
import { changeLog, removeLog } from "./actions";
import { scaled } from "./format";
import { Portion } from "./portion-picker";
import { Problem, useSave } from "./use-save";
import type { DayLog, DaySlot } from "./view";

/** What was logged for a meal time, to correct or remove. */
export function LoggedSheet({ entry, onChanged, onEmpty, onFood }: { entry: DaySlot; onChanged: () => void; onEmpty: () => void; onFood: () => void }) {
  return (
    <div>
      <ul className="grid gap-6">
        {entry.logs.map((log) => <Entry key={log.id} log={log} onSaved={onChanged} onRemoved={() => { onChanged(); if (entry.logs.length === 1) onEmpty(); }} />)}
      </ul>
      <button type="button" onClick={onFood} className="pill-quiet press mt-6 w-full">Add another food</button>
    </div>
  );
}

function Entry({ log, onSaved, onRemoved }: { log: DayLog; onSaved: () => void; onRemoved: () => void }) {
  const [amount, setAmount] = useState(log.amount);
  const { busy, error, save } = useSave();
  const skipped = log.status === "skipped";
  const shown = amount !== null && log.amount ? scaled(log.nutrients, amount / log.amount) : log.nutrients;
  return (
    <li className="border-b border-hair pb-5 last:border-0 last:pb-0">
      <h3 className="mb-3 text-title">{skipped ? "You skipped this one" : log.name}</h3>
      {!skipped && <Facts kcal={shown.kcal} protein={shown.protein} />}
      {log.portion && amount !== null && <div className="mt-4"><Portion {...log.portion} value={amount} onChange={setAmount} disabled={busy} /></div>}
      {!log.portion && amount !== null && <div className="mt-4"><Drum label="grams" note="grams" most={3000} value={amount} onChange={(value) => setAmount(value ?? log.amount)} step={(value, by) => Math.max(5, Math.round(((value ?? 0) + by * 10) / 5) * 5)} /></div>}
      {amount !== null && amount !== log.amount && <button type="button" onClick={() => save(() => changeLog(log.id, amount), onSaved)} disabled={busy} aria-busy={busy} className="pill press mt-4 aria-busy:opacity-60">Save change</button>}
      <Problem>{error}</Problem>
      <div className="mt-1.5 flex justify-between gap-3 text-note font-medium">
        {log.mealId ? <Link href={`/diet/meal/${log.mealId}?portion=${amount ?? 1}`} className="press flex min-h-11 min-w-11 items-center">Recipe</Link> : <span />}
        <button type="button" onClick={() => save(() => removeLog(log.id), onRemoved)} disabled={busy} className="press min-h-11 min-w-11 text-mute">{skipped ? "I didn't skip it" : "Remove"}</button>
      </div>
    </li>
  );
}
