"use client";
import { useState } from "react";
import { Message } from "@/components/collapse";
import { NumberField } from "@/features/progress/number-field";
import { doubtText } from "@/features/progress/text";
import type { Doubt, Numbers } from "@/features/progress/types";
import { readNumber } from "@/lib/number";
import { toKg, toShown, unitName, type Units } from "@/lib/units";

export type Asked = { numbers: Numbers; doubt: Doubt };

/** Asked before an unlikely set is logged. The likely number is one tap away, and the person always has the last word. */
export function DoubtQuestion({ asked: { numbers, doubt }, timed, units, onAnswer }: { asked: Asked; timed: boolean; units: Units; onAnswer: (numbers: Numbers, confirmed: boolean) => void }) {
  const load = doubt.field === "load";
  const { ask, why, show } = doubtText(doubt, timed, units);
  const [changing, setChanging] = useState(false);
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  const take = (value: number) => onAnswer(load ? { ...numbers, loadKg: value } : { ...numbers, amount: value }, false);
  const change = () => {
    const value = readNumber(typed);
    if (value === null || !(value > 0) || value > (load ? (units === "IMPERIAL" ? 2200 : 1000) : 7200)) return setWrong(true);
    take(load ? toKg(value, units) : Math.round(value));
  };
  return (
    <div role="alert">
      <p className="text-title font-semibold tracking-[-0.03em]">{ask}</p>
      <p className="mt-2 text-mute">{why}</p>
      {changing ? (
        <div className="arrive mt-5">
          <NumberField autoFocus label={load ? "Weight" : timed ? "Seconds" : "Reps"} unit={load ? unitName(units) : timed ? "s" : "reps"} value={typed} onChange={(value) => { setWrong(false); setTyped(value); }} />
          <Message role="alert" className="pt-2 text-note text-danger">{wrong && "Enter a number."}</Message>
          <button type="button" className="pill press mt-4" onClick={change}>Save set</button>
        </div>
      ) : (
        <div className="mt-5 grid gap-2.5">
          {doubt.guess !== null && <button type="button" className="pill press" onClick={() => take(doubt.guess!)}>I meant {show(doubt.guess)}</button>}
          <button type="button" className={`${doubt.guess === null ? "pill" : "pill-quiet"} press`} onClick={() => { setTyped(String(load ? toShown(numbers.loadKg!, units) : numbers.amount)); setChanging(true); }}>Change it</button>
          <button type="button" className="pill-quiet press" onClick={() => onAnswer(numbers, true)}>{show(doubt.value)} is right</button>
        </div>
      )}
    </div>
  );
}
