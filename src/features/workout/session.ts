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
export const editSet = (session: Session, index: number, at: number, update: Partial<LoggedSet>) => change(session, index, (exercise) => ({ ...exercise, sets: exercise.sets.map((set, position) => (position === at ? { ...set, ...update } : set)) }));
export const removeSet = (session: Session, index: number, at: number) => change(session, index, (exercise) => ({ ...exercise, sets: exercise.sets.filter((_, position) => position !== at) }));

/** Swaps an exercise for today. Sets already done stay logged under the old exercise. */
export function swapExercise(session: Session, index: number, card: ExerciseCard): Session {
  const old = session.exercises[index]!;
  const next = log({ ...card, sets: Math.max(1, old.targetSets - old.sets.length), restSec: old.restSec, inReserve: old.inReserve });
  return { ...session, exercises: session.exercises.flatMap((exercise, at) => (at !== index ? [exercise] : old.sets.length ? [{ ...old, targetSets: old.sets.length }, next] : [next])) };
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

/** What the drums show for the next set: this workout first, then the same set last time, then the plan's lowest target. */
export function suggestSet(exercise: LoggedExercise, card?: Pick<ExerciseCard, "last" | "owned">): Pick<LoggedSet, "amount" | "loadKg"> {
  const before = exercise.sets.at(-1);
  if (before) return { amount: before.amount, loadKg: before.loadKg };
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
