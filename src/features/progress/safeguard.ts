import { addDays, type Day } from "@/lib/days";
import { toShown } from "@/lib/units";
import { easierStep, harderBy, harderStep, isHelp, lifting, type Rack } from "./load";
import type { Advice, Past, Situation } from "./progression";
import { counts } from "./typos";

/**
 * The last check on every suggestion, whatever rule made it. It knows nothing about those rules, only what was done:
 * only weights that are in this place, never more than the best recent sets allow, at most one step above what was done for that many reps,
 * and nothing harder after a workout with nothing left, or the first time back after three weeks away. A suggestion that breaks this is made easier until it fits.
 */

/** Sets from this many days up to the last one say what someone can do, and always the last workout like this one. One light workout at the end must not decide. */
const RECENT_DAYS = 42;
const AWAY_DAYS = 21;
/** After this much training since a break, newer work says more than what was done before it. */
const BACK_DAYS = 42;
const daysFrom = (from: Day, to: Day) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
/** Loads count as the same within this, because pounds are rounded. */
const SAME = 0.13;
export const KEPT = "Kept to what you've shown lately, to be on the safe side.";

/** Clean reps left after a set: what the person said, or what was planned. */
export const spareAfter = (set: { inReserve: number | null }, past: Pick<Past, "inReserve">) => set.inReserve === null ? Math.min(3, Math.max(1, past.inReserve)) : Math.min(3, set.inReserve);

const hardest = (loads: (number | null)[], help: boolean) => loads.reduce((most, load) => (most === null || (load !== null && harderBy(load, most, help) > 0) ? load : most), null);

/** Whether this kind of workout wasn't done again since three weeks without the exercise, however much else was done after them. */
function notBackYet(history: readonly Past[], last: Past, today: Day) {
  const later = [...new Set(history.filter((past) => past.day > last.day && past.sets.some(counts)).map((past) => past.day)), today].sort();
  return later.some((day, index) => daysFrom(later[index - 1] ?? last.day, day) >= AWAY_DAYS && daysFrom(day, today) < BACK_DAYS);
}

/** The newest normal workout with the same kind of target, in the same place when loads matter. */
export function lastLike({ history, place, exercise, target }: Situation): Past | undefined {
  const done = history.filter((past) => past.sets.some(counts));
  const here = exercise.loadType === "bodyweight" ? done : done.filter((past) => !place || past.place === place);
  const normal = here.filter((past) => past.inReserve < 4);
  return normal.find((past) => past.low === target.low && past.high === target.high) ?? normal[0] ?? here[0] ?? done[0];
}

export function keptSafe(advice: Advice, situation: Situation): Advice {
  const { exercise, history, place, target, owned, units, least, most, bodyKg, today } = situation;
  const { timed } = exercise;
  const help = isHelp(exercise);
  const band = exercise.loadType === "band" && !help;
  const rack: Rack = { owned, units, help, least, most };
  const lifted = lifting(exercise, bodyKg);
  const isHere = (load: number | null) => load === null || !owned.length || owned.some((item) => toShown(item, units) === toShown(load, units));

  const sets = history.flatMap((past) => past.sets.filter(counts).map((set) => ({ ...set, day: past.day, spare: spareAfter(set, past) })));
  const newest = sets.reduce<Day | undefined>((day, set) => (!day || set.day > day ? set.day : day), undefined);
  const last = lastLike(situation);
  const recent = sets.filter((set) => set.day === last!.day || set.day >= addDays(newest!, -RECENT_DAYS));
  // The newest workouts in this place, at any range, recovery or not. Nothing left there means nothing goes up here either.
  const here = history.filter((past) => past.sets.some(counts) && (!place || exercise.loadType === "bodyweight" || past.place === place));
  const normal = here.find((past) => past.inReserve < 4);
  const back = last !== undefined && notBackYet(history, last, today);
  const held = back || [last, here[0], normal].some((past) => past?.sets.some((set) => counts(set) && set.inReserve === 0));
  // Without a break, newer work at another range says more than the last time at this one, once that is three weeks ago.
  const limits = last && !back && normal && daysFrom(last.day, today) >= AWAY_DAYS ? [last, normal] : last ? [last] : [];
  // The first time after three weeks off, only the newest normal workouts say what is possible, here or anywhere.
  const shown = newest && daysFrom(newest, today) >= AWAY_DAYS ? [history.find((past) => past.inReserve < 4 && past.sets.some(counts)), normal].flatMap((past) => past?.sets.filter(counts).filter((set) => set.loadKg !== null).map((set) => ({ ...set, spare: 0 })) ?? []) : [];
  const lastLoad = hardest(limits.flatMap((past) => past.sets.filter(counts).map((set) => set.loadKg)), help);

  function fits(load: number | null, amount: number) {
    if (!isHere(load)) return false;
    if (!sets.length) return true;
    const nearly = timed ? 5 : 1;
    const longest = (list: typeof sets) => { const top = Math.max(...list.map((set) => set.amount)); return held ? top : Math.max(top + nearly, timed ? Math.ceil(top * 1.1) : 0); };
    const loaded = sets.filter((set) => set.loadKg !== null);
    if (load === null || !loaded.length) return amount <= longest(load === null && loaded.length < sets.length ? sets.filter((set) => set.loadKg === null) : sets);
    if (held && lastLoad !== null && harderBy(load, lastLoad, help) > SAME) return false;
    // One step above the hardest load done for about that many reps, or as hard as a heavier load with fewer reps.
    const enough = loaded.filter((set) => set.amount >= amount - nearly);
    const done = hardest(enough.map((set) => set.loadKg), help);
    const step = done === null ? null : (harderStep(done, rack) ?? done);
    const same = Math.max(...loaded.map((set) => timed ? (amount <= longest([set]) ? lifted(set.loadKg!) : 0) : Math.min(lifted(set.loadKg!), (lifted(set.loadKg!) * (30 + set.amount + (held ? 0 : set.spare))) / (30 + amount))));
    const oneStep = step !== null && harderBy(load, step, help) <= SAME;
    if (!oneStep && lifted(load) > same + SAME) return false;
    if (timed) return amount <= longest(loaded);
    const able = Math.max(...(shown.length ? shown : recent).filter((set) => set.loadKg !== null).map((set) => lifted(set.loadKg!) * (30 + set.amount + (held ? 0 : set.spare))));
    if (lifted(load) * (30 + amount) <= able + 1e-6 + SAME * 30) return true;
    // The label on a band says little. A stronger one can be held with some slack, for far fewer reps.
    return band && !held && oneStep && loaded.some((set) => load <= set.loadKg! * 2 + SAME && amount * 1.5 <= set.amount);
  }

  if (advice.sets.every(({ loadKg, amount }) => fits(loadKg, amount))) return advice;
  const asked = Math.max(...advice.sets.map((set) => set.amount));
  const first = hardest(advice.sets.map((set) => set.loadKg), help);
  let load = isHere(first) ? first : (owned.filter((item) => harderBy(item, first, help) <= 0).sort((a, b) => harderBy(b, a, help))[0] ?? null);
  let found: { load: number | null; amount: number } | undefined;
  for (let guard = 0; guard < 400 && (load !== null || first === null); guard++) {
    let amount = asked;
    while (amount > 0 && !fits(load, amount)) amount--;
    if (amount > (found?.amount ?? 0)) found = { load, amount };
    if (amount >= Math.min(target.low, asked) || load === null) break;
    load = easierStep(load, rack);
  }
  const { load: loadKg, amount } = found ?? { load: null, amount: 0 };
  if (!found) return { kind: "first", reason: "Nothing here is light enough for this one yet. Swap it for today.", ready: "easier", sets: [] };
  return { kind: "repeat", reason: KEPT, ready: null, sets: advice.sets.map((set) => ({ loadKg, amount: Math.min(set.amount, amount) })) };
}
