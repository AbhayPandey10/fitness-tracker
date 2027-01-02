"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Collapse, Message, Swap } from "@/components/collapse";
import { formatDay } from "@/lib/days";
import { readNumber } from "@/lib/number";
import { toKg, toShown, unitName, type Units } from "@/lib/units";
import { answerCheck } from "./actions";
import { NumberField } from "./number-field";
import { numbersText, seconds } from "./text";
import type { SetCheck } from "./types";

const keyOf = ({ workoutId, exercise, set, amount, loadKg }: SetCheck) => [workoutId, exercise, set, amount, loadKg].join();

/** Logged numbers that look mistyped, one question at a time. Nothing else on the page waits for an answer. */
export function SetChecks({ checks, units }: { checks: SetCheck[]; units: Units }) {
  const router = useRouter();
  const [answered, setAnswered] = useState<string[]>([]);
  const [changing, setChanging] = useState(false);
  const [typed, setTyped] = useState({ load: "", amount: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const left = checks.filter((check) => !answered.includes(keyOf(check)));
  const check = left[0];

  const send = (answer: { right: true } | { amount: number; loadKg: number | null }) => start(async () => {
    setError(null);
    const { workoutId, exercise, set, amount, loadKg } = check!;
    const reply = await answerCheck({ workoutId, exercise, set, amount, loadKg }, answer).catch(() => null);
    if (!reply?.ok) return setError(reply?.note ?? "Not saved. Check your connection, then try again.");
    setAnswered((old) => [...old, keyOf(check!)]);
    setChanging(false);
    router.refresh();
  });
  const change = () => {
    const loadKg = check!.loadKg === null ? null : readNumber(typed.load);
    const amount = readNumber(typed.amount);
    if (amount === null || !(amount >= 1) || amount > 7200 || (loadKg !== null && !(loadKg >= 0 && loadKg <= 2200))) return setError("Enter both numbers.");
    send({ amount: Math.round(amount), loadKg: loadKg === null ? null : toKg(loadKg, units) });
  };
  return (
    <Collapse open={!!check}>{check && (
      <section aria-labelledby="check" className="card mb-4 p-6">
        <Swap as="div" id={keyOf(check)}>
          <p className="text-note text-mute">{check.name}, {formatDay(check.day, { day: "numeric", month: "long" })}{left.length > 1 ? `. ${left.length} to check` : ""}</p>
          <h2 id="check" className="mt-1 text-title">{numbersText(check, check.timed, units)}? That looks like a typo.</h2>
          <p className="mt-2 text-note text-mute">It stays out of your records until you answer.</p>
          <Collapse open={changing}>{changing && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(8rem,1fr))] gap-3 pt-4">
              {check.loadKg !== null && <NumberField label="Weight" unit={unitName(units)} value={typed.load} onChange={(load) => setTyped({ ...typed, load })} />}
              <NumberField label={check.timed ? "Seconds" : "Reps"} unit={check.timed ? "s" : "reps"} value={typed.amount} onChange={(amount) => setTyped({ ...typed, amount })} />
            </div>
          )}</Collapse>
          <div className="mt-5 flex flex-wrap gap-2.5">
            {changing ? <button type="button" disabled={busy} aria-busy={busy} className="pill press" onClick={change}>Save</button> : <>
              {check.guess !== null && <button type="button" disabled={busy} className="pill-quiet press grow" onClick={() => send(check.doubt === "load" ? { amount: check.amount, loadKg: check.guess } : { amount: check.guess!, loadKg: check.loadKg })}>It was {check.doubt === "load" ? `${toShown(check.guess, units)} ${unitName(units)}` : check.timed ? seconds(check.guess) : check.guess}</button>}
              <button type="button" disabled={busy} className="pill-quiet press grow" onClick={() => { setError(null); setTyped({ load: check.loadKg === null ? "" : String(toShown(check.loadKg, units)), amount: String(check.amount) }); setChanging(true); }}>Change it</button>
              <button type="button" disabled={busy} className="pill-quiet press grow" onClick={() => send({ right: true })}>It&apos;s right</button>
            </>}
          </div>
          <Message role="alert" className="pt-3 text-note text-danger">{error}</Message>
        </Swap>
      </section>
    )}</Collapse>
  );
}
