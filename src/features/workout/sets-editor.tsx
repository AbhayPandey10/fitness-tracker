"use client";
import { Icon } from "@/components/icons";
import { loadLabel } from "@/features/exercises/load-label";
import { readNumber } from "@/lib/number";
import { toKg, toShown, unitName, type Units } from "@/lib/units";
import type { LoggedExercise, LoggedSet } from "./types";

const box = "field min-h-12 px-3 text-center text-lg font-semibold tabular-nums";

/** Corrects sets that are already logged, during a workout or later. */
export function SetsEditor({ exercise, units, onEdit, onRemove }: { exercise: LoggedExercise; units: Units; onEdit: (at: number, change: Partial<LoggedSet>) => void; onRemove: (at: number) => void }) {
  const read = (text: string, most: number) => { const value = readNumber(text); return value !== null && Number.isFinite(value) && value >= 0 && value <= most ? value : null; };
  const amount = exercise.timed ? "seconds" : "reps";
  if (!exercise.sets.length) return <p className="text-mute">No sets logged.</p>;
  const label = loadLabel(exercise);
  return (
    <>
    {label && <p className="mb-3 text-note text-mute">{label.long}</p>}
    <ul className="grid gap-2.5">
      {exercise.sets.map((set, at) => (
        // The time a set was done never changes, so it keeps each row's typing in the right place.
        <li key={set.doneAt + at} className="flex items-center gap-2.5">
          <span className="w-11 shrink-0 text-note text-mute">Set {at + 1}</span>
          {exercise.loadType !== "bodyweight" && (
            <label className="relative grow"><span className="sr-only">{`Set ${at + 1} ${unitName(units)}`}</span>
              <input className={box} inputMode="decimal" autoComplete="off" defaultValue={set.loadKg === null ? "" : toShown(set.loadKg, units)} placeholder="–"
                onBlur={(event) => { const value = read(event.target.value, 2000); if (event.target.value.trim() && value === null) event.target.value = set.loadKg === null ? "" : String(toShown(set.loadKg, units)); else onEdit(at, { loadKg: value === null ? null : Math.min(1000, toKg(value, units)) }); }} />
              <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-mute">{unitName(units)}</span>
            </label>
          )}
          <label className="relative grow"><span className="sr-only">{`Set ${at + 1} ${amount}`}</span>
            <input className={box} inputMode="numeric" autoComplete="off" defaultValue={set.amount}
              onBlur={(event) => { const value = read(event.target.value, 7200); if (value === null) event.target.value = String(set.amount); else onEdit(at, { amount: Math.round(value) }); }} />
            <span aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-mute">{exercise.timed ? "s" : "reps"}</span>
          </label>
          <button type="button" onClick={() => onRemove(at)} aria-label={`Delete set ${at + 1}`} className="press grid size-11 shrink-0 place-items-center rounded-full bg-well"><Icon name="close" className="size-4" /></button>
        </li>
      ))}
    </ul>
    </>
  );
}
