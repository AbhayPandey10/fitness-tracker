"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Message, Swap } from "@/components/collapse";
import { Details } from "@/components/details";
import { Icon } from "@/components/icons";
import { Segmented } from "@/components/segmented";
import { Sheet } from "@/components/sheet";
import { formatDay, type Day } from "@/lib/days";
import { deletePause, endPause, startPause } from "./actions";
import { PAUSE_NAMES, PAUSE_REASONS, type Pause } from "./pause";

const LOST = "Not saved. Check your connection, then try again.";
const long = (day: Day) => formatDay(day, { day: "numeric", month: "long" });

/** Time off for illness, injury or travel. Ranks wait, and nothing asks for more. */
export function PauseCard({ pause, pauses, today }: { /** The one running today */ pause: Pause | null; /** All of them, newest first */ pauses: Pause[]; today: Day }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<Pause["reason"]>("ill");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useTransition();
  const send = (work: () => Promise<{ ok: boolean; note: string }>) => run(async () => {
    setError(null);
    const reply = await work().catch(() => null);
    if (!reply?.ok) return setError(reply?.note ?? LOST);
    setOpen(false);
    router.refresh();
  });
  const others = pauses.filter(({ id }) => id !== pause?.id);
  const day = (label: string, value: string, set: (day: string) => void, limits: { min?: Day; max?: Day; required?: boolean }) => (
    <label className="flex min-h-14 flex-wrap items-center justify-between gap-x-4"><span className="font-semibold">{label}</span><input type="date" value={value} {...limits} onChange={(event) => { setError(null); set(event.target.value); }} className="field w-auto px-3.5" /></label>
  );
  return (
    <section aria-labelledby="pause" className="card p-5 pt-6">
      <h2 id="pause" className="text-title">{pause ? "Paused" : "Need a break?"}</h2>
      <p className="mt-2 text-mute">{pause ? `${PAUSE_NAMES[pause.reason]}, since ${long(pause.from)}${pause.to ? `, until ${long(pause.to)}` : ""}. Your ranks wait for you. Your next workout ends the pause.` : "When you're ill, injured or away, pause your ranks so the time off doesn't lower them."}</p>
      <button type="button" disabled={busy} aria-busy={busy} className="pill-quiet press mt-4 w-full aria-busy:opacity-60" onClick={() => (pause ? send(() => endPause({ id: pause.id })) : setOpen(true))}>{pause ? "End the pause" : "Pause"}</button>
      {!open && <Message role="alert" className="pt-3 text-note text-danger">{error}</Message>}
      {others.length > 0 && (
        <Details className="mt-2 -mb-3" summaryClass="min-h-12 gap-2 font-semibold" summary={<>Other pauses<Icon name="back" className="turn size-4 -rotate-90" /></>}>
          <ul>{others.map((one) => <Past key={one.id} pause={one} busy={busy} onDelete={() => send(() => deletePause(one.id))} />)}</ul>
        </Details>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Pause your ranks">
        <Segmented legend="Why" name="reason" options={PAUSE_REASONS.map((value) => ({ value, label: PAUSE_NAMES[value] }))} value={reason} onChange={setReason} />
        <div className="mt-4 grid gap-2.5">
          {day("From", from, (value) => { if (value) setFrom(value); }, { max: today, required: true })}
          {day("Until, if you know", to, setTo, { min: from })}
        </div>
        <p className="mt-2 text-note text-mute">For your streak, a pause counts from up to 14 days before the day you add it.</p>
        <button type="button" disabled={busy} aria-busy={busy} className="pill press mt-4 aria-busy:opacity-60" onClick={() => send(() => startPause({ reason, from, to: to || null }))}>Start the pause</button>
        <Message role="alert" className="pt-3 text-note text-danger">{error}</Message>
      </Sheet>
    </section>
  );
}

function Past({ pause: { reason, from, to }, busy, onDelete }: { pause: Pause; busy: boolean; onDelete: () => void }) {
  const [sure, setSure] = useState(false);
  const span = !to ? `from ${long(from)}` : from === to ? long(from) : `${long(from)} to ${long(to)}`;
  return (
    <li className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 border-t border-hair py-1.5">
      <span>{PAUSE_NAMES[reason]}<span className="block text-note text-mute">{span}</span></span>
      <button type="button" disabled={busy} aria-label={sure ? undefined : `Remove the pause ${span}`} className="press min-h-11 min-w-11 font-semibold text-danger" onClick={() => (sure ? onDelete() : setSure(true))}><Swap id={`${sure}`}>{sure ? "Tap again" : "Remove"}</Swap></button>
    </li>
  );
}
