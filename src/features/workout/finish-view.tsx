"use client";
import { useState } from "react";
import { Swap } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { toShown, unitName, type Units } from "@/lib/units";
import { setsDone, setsPlanned } from "./session";
import type { LoggedExercise, Session } from "./types";

/** The sets on one line. Without any weights the unit comes once, at the end. Mixed sets each say their own. */
export const setText = (exercise: LoggedExercise, units: Units) => {
  const reps = (count: number) => `${count} ${count === 1 ? "rep" : "reps"}`;
  const bare = !exercise.timed && exercise.sets.every((set) => set.loadKg === null);
  const last = exercise.sets.length - 1;
  return exercise.sets.map((set, index) => {
    if (set.loadKg !== null) return `${toShown(set.loadKg, units)} ${unitName(units)} × ${set.amount}${exercise.timed ? " s" : ""}`;
    return exercise.timed ? `${set.amount} s` : bare && index < last ? `${set.amount}` : reps(set.amount);
  }).join(", ");
};

/** The last look before a workout is saved: what was done, and room for a note. */
export function FinishView({ session, units, onBack, onSave, onDiscard }: { session: Session; units: Units; onBack: () => void; onSave: (notes: string) => Promise<boolean>; onDiscard: () => void }) {
  const [busy, setBusy] = useState(false);
  const [kept, setKept] = useState(false);
  const [notes, setNotes] = useState(session.notes);
  const [minutes] = useState(() => Math.max(1, Math.round((Date.now() - Date.parse(session.startedAt)) / 60_000)));
  const done = setsDone(session);
  const planned = setsPlanned(session);
  const trained = session.exercises.filter((exercise) => exercise.sets.length);

  if (kept) {
    return (
      <main className="arrive mx-auto grid min-h-dvh max-w-md content-center px-6">
        <h1 className="text-heading">Saved on this phone</h1>
        <p className="mt-3 text-mute">There is no connection right now. Your workout will sync by itself the next time you open the app online.</p>
        <a href="/today" className="pill press mt-7">Done</a>
      </main>
    );
  }
  return (
    <main className="arrive mx-auto max-w-lg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
      <button type="button" onClick={onBack} aria-label="Back to the workout" className="press -ml-2 mt-3 grid size-11 place-items-center"><Icon name="back" /></button>
      <h1 className="mt-5 px-1.5 text-display font-semibold">{done === 0 ? "No sets yet" : done >= planned ? "All done" : `${done} of ${planned} sets`}</h1>
      <p className="mt-3 px-1.5 text-mute">{done === 0 ? "Log a set first, or leave without saving." : `${session.title}, ${minutes} ${minutes === 1 ? "minute" : "minutes"}.${done < planned ? " A shorter workout still counts." : ""}`}</p>
      {trained.length > 0 && (
        <ul className="card mt-6 px-5">
          {trained.map((exercise, index) => (
            <li key={index} className="border-b border-hair py-3.5 last:border-0"><p className="font-semibold leading-snug">{exercise.name}</p><p className="mt-0.5 tabular-nums text-mute">{setText(exercise, units)}</p></li>
          ))}
        </ul>
      )}
      {done > 0 && (
        <label className="mt-5 block"><span className="mb-2 block px-1.5 font-semibold">Notes</span>
          <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} rows={3} placeholder="How it felt, or what to change next time" className="field py-3.5" />
        </label>
      )}
      <div className="mt-6 grid gap-2">
        {done > 0 && <button type="button" disabled={busy} aria-busy={busy} className="pill press aria-busy:opacity-60" onClick={async () => { setBusy(true); setKept(!(await onSave(notes).catch(() => false))); }}>Save workout</button>}
        {done === 0 && <button type="button" className="pill press" onClick={onBack}>Back to the workout</button>}
        <Discard needsCheck={done > 0} onDiscard={onDiscard} />
      </div>
    </main>
  );
}

function Discard({ needsCheck, onDiscard }: { needsCheck: boolean; onDiscard: () => void }) {
  const [sure, setSure] = useState(false);
  return <button type="button" className="press min-h-12 font-semibold text-danger" onClick={() => (needsCheck && !sure ? setSure(true) : onDiscard())}><Swap id={`${sure}`}>{sure ? "Tap again to delete these sets" : "Leave without saving"}</Swap></button>;
}
