import { isHelp } from "@/features/progress/load";
import type { Suggestion } from "@/features/progress/types";
import type { Bundle, ExerciseCard, LoggedExercise, LoggedSet, PlannedItem, Session, Status } from "./types";

/** Pure rules for a workout in progress. They run on the phone and are checked again on the server. */

const log = (item: ExerciseCard & Pick<PlannedItem, "sets" | "restSec" | "inReserve">): LoggedExercise => ({
  exerciseId: item.exerciseId, name: item.name, loadType: item.loadType, timed: item.timed, perSide: item.perSide,
  targetSets: item.sets, low: item.low, high: item.high, restSec: item.restSec, inReserve: item.inReserve, sets: [],
});

export function startSession(bundle: Bundle, id: string, day: string, now: string): Session {
  return { id, plannedKey: bundle.key, day, title: bundle.title, location: bundle.location, status: "active", notes: "", startedAt: now, finishedAt: null, editedAt: now, exercises: bundle.exercises.map(log) };
}

const change = (session: Session, index: number, update: (exercise: LoggedExercise) => LoggedExercise): Session => ({ ...session, exercises: session.exercises.map((exercise, at) => (at === index ? update(exercise) : exercise)) });

export const addSet = (session: Session, index: number, set: LoggedSet) => change(session, index, (exercise) => ({ ...exercise, sets: [...exercise.sets, set] }));
export const editSet = (session: Session, index: number, at: number, update: Partial<LoggedSet>) => change(session, index, (exercise) => ({ ...exercise, sets: exercise.sets.map((set, position) => (position === at ? corrected(set, update) : set)) }));
/** An answer about unusual numbers only holds for those numbers. */
function corrected(set: LoggedSet, update: Partial<LoggedSet>): LoggedSet {
  const next = { ...set, ...update };
  if (next.amount === set.amount && next.loadKg === set.loadKg) return next;
  return { amount: next.amount, loadKg: next.loadKg, inReserve: next.inReserve, doneAt: next.doneAt, ...(update.confirmed && { confirmed: true }) };
}
export const removeSet = (session: Session, index: number, at: number) => change(session, index, (exercise) => ({ ...exercise, sets: exercise.sets.filter((_, position) => position !== at) }));

/** Swaps an exercise for today. Sets already done stay logged under the old exercise. */
export function swapExercise(session: Session, index: number, card: ExerciseCard): Session {
  const old = session.exercises[index]!;
  const next = log({ ...card, sets: Math.max(1, old.targetSets - old.sets.length), restSec: old.restSec, inReserve: old.inReserve });
  // Two of four sets are still two of four, so suggestions don't take them for the whole exercise.
  const planned = old.plannedSets ?? (old.sets.length ? old.targetSets : undefined);
  const both = (exercise: LoggedExercise) => (planned ? { ...exercise, plannedSets: planned } : exercise);
  return { ...session, exercises: session.exercises.flatMap((exercise, at) => (at !== index ? [exercise] : old.sets.length ? [both({ ...old, targetSets: old.sets.length }), both(next)] : [both(next)])) };
}

/** A time for a change that is always later than the copy it was made to, even on a phone with a slow clock. */
export const stampAfter = (editedAt: string) => new Date(Math.max(Date.now(), Date.parse(editedAt) + 1)).toISOString();

/** Two devices changed the same workout. The newer numbers win, and no set that only one of them has is lost. */
export function mergeSessions(newer: Session, older: Session): Session {
  const left = [...older.exercises];
  const take = (id: string) => { const at = left.findIndex((item) => item.exerciseId === id); return at < 0 ? undefined : left.splice(at, 1)[0]; };
  const known = new Set(newer.exercises.flatMap((exercise) => exercise.sets.map((set) => set.doneAt)));
  const exercises = newer.exercises.map((exercise) => {
    const more = take(exercise.exerciseId)?.sets.filter((set) => !known.has(set.doneAt)) ?? [];
    return more.length ? { ...exercise, sets: [...exercise.sets, ...more].sort((a, b) => a.doneAt.localeCompare(b.doneAt)) } : exercise;
  });
  const both: Session = { ...newer, exercises: [...exercises, ...left.map((item) => ({ ...item, sets: item.sets.filter((set) => !known.has(set.doneAt)) })).filter((item) => item.sets.length)], notes: newer.notes || older.notes, finishedAt: newer.finishedAt ?? older.finishedAt, editedAt: stampAfter(newer.editedAt) };
  const finished = [newer, older].some(({ status }) => status === "completed" || status === "partial");
  return { ...both, status: finished ? finalStatus(both) : setsDone(both) ? "active" : newer.status };
}

export const setsDone = (session: Session) => session.exercises.reduce((sum, exercise) => sum + exercise.sets.length, 0);
export const setsPlanned = (session: Session) => session.exercises.reduce((sum, exercise) => sum + exercise.targetSets, 0);
export const isDone = (exercise: LoggedExercise) => exercise.sets.length >= exercise.targetSets;
/** The next exercise with sets left, looking forward first and then from the start. */
export function nextOpen(session: Session, from: number) {
  const count = session.exercises.length;
  for (let step = 1; step <= count; step++) if (!isDone(session.exercises[(from + step) % count]!)) return (from + step) % count;
  return null;
}
/** Extra sets on one exercise do not make up for skipping another. */
export const finalStatus = (session: Session): Exclude<Status, "active" | "skipped"> => (session.exercises.every(isDone) ? "completed" : "partial");
export const finishSession = (session: Session, now: string): Session => ({ ...session, status: finalStatus(session), finishedAt: now });

/** What to start with on a day. After a long break without a connection, the lighter start the phone already has. */
export const suggestionFor = (card: Pick<ExerciseCard, "next" | "later"> | undefined, day?: string): Suggestion | undefined => (day ? card?.later?.findLast(({ from }) => from <= day)?.next : undefined) ?? card?.next;

/** What the drums show for the next set: the suggestion, unless this workout is going differently, then last time, then the plan's lowest target. */
export function suggestSet(exercise: LoggedExercise, card?: Pick<ExerciseCard, "last" | "owned" | "next" | "later">, day?: string): Pick<LoggedSet, "amount" | "loadKg"> {
  const before = exercise.sets.at(-1);
  const suggestion = suggestionFor(card, day);
  const planned = suggestion?.sets ?? [];
  const next = planned[exercise.sets.length] ?? planned.at(-1);
  const goal = planned[exercise.sets.length - 1] ?? planned.at(-1);
  // Someone who chose another weight, or got fewer reps, carries on from what they did.
  if (before && next && goal && before.loadKg === next.loadKg) return { amount: before.amount < goal.amount ? Math.min(before.amount, next.amount) : next.amount, loadKg: next.loadKg };
  if (!before && next) return { amount: next.amount, loadKg: next.loadKg };
  if (before) return { amount: before.amount, loadKg: before.loadKg };
  // Everything here is too heavy: no number is suggested, so the drums start at the easiest there is.
  if (suggestion && card?.owned.length) return { amount: 1, loadKg: isHelp(exercise) ? Math.max(...card.owned) : Math.min(...card.owned) };
  const last = card?.last?.sets[0];
  if (last) return { amount: last.amount, loadKg: last.loadKg };
  return { amount: exercise.low, loadKg: exercise.loadType === "bodyweight" ? null : (card?.owned[0] ?? null) };
}

/** The next value up or down. Someone who owns fixed weights steps through those. */
export function stepValue(value: number | null, direction: 1 | -1, step: number, choices: readonly number[] = [], most = 999) {
  if (choices.length) {
    const sorted = [...choices].sort((a, b) => a - b);
    if (value === null) return sorted[0]!;
    return (direction > 0 ? sorted.find((item) => item > value) : sorted.findLast((item) => item < value)) ?? value;
  }
  if (value === null) return direction > 0 ? step : null;
  const raw = direction > 0 ? Math.floor(value / step + 1e-6) + 1 : Math.ceil(value / step - 1e-6) - 1;
  return Math.min(most, Math.max(0, Math.round(raw * step * 100) / 100));
}
