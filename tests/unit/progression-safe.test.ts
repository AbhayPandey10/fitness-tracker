import { describe, expect, it } from "vitest";
import type { Advice, Past, Situation } from "@/features/progress/progression";
import { suggest, suggestLater } from "@/features/progress/progression";
import { KEPT, keptSafe } from "@/features/progress/safeguard";
import { addDays } from "@/lib/days";
import { randomFrom } from "./random";

/**
 * Checks suggestions only against what was done, with its own sums, for random people of every kind.
 * Nothing here follows the rules in progression.ts, so a new rule or a mistake in one can't hide.
 */

const TODAY = "2030-03-01";
const ago = (days: number) => addDays(TODAY, -days);
/** Set RUNS and SEED to try many more people than the usual tests have time for. */
const [RUNS, SEED] = [Number(process.env.RUNS ?? 12_000), Number(process.env.SEED ?? 5)];
const LB = 0.45359237;
type Kind = { name: string; exercise: Situation["exercise"]; /** Part of a 70 kg body that is lifted too */ body: number; help?: boolean; /** Can be done with nothing added */ empty?: boolean };
const KINDS: Kind[] = [
  { name: "weight", exercise: { name: "Curl", loadType: "weight", timed: false, perSide: false, pattern: "elbow_flexion" }, body: 0 },
  { name: "squat", exercise: { name: "Goblet squat", loadType: "weight", timed: false, perSide: true, pattern: "squat" }, body: 42 },
  { name: "plates on a bar", exercise: { name: "T-bar row", loadType: "weight", timed: false, perSide: false, pattern: "horizontal_pull", bar: 10 }, body: 10, empty: true },
  { name: "weight on a belt", exercise: { name: "Weighted pull-up", loadType: "weight", timed: false, perSide: false, pattern: "vertical_pull", body: 1 }, body: 70, empty: true },
  { name: "machine help", exercise: { name: "Machine-assisted pull-up", loadType: "assist", timed: false, perSide: false, pattern: "vertical_pull" }, body: 70, help: true },
  { name: "band help", exercise: { name: "Band-assisted pull-up", loadType: "band", timed: false, perSide: false, pattern: "vertical_pull" }, body: 70, help: true },
  { name: "band", exercise: { name: "Band row", loadType: "band", timed: false, perSide: false, pattern: "horizontal_pull" }, body: 0 },
  { name: "bodyweight", exercise: { name: "Push-up", loadType: "bodyweight", timed: false, perSide: false, pattern: "horizontal_push" }, body: 0 },
  { name: "hold", exercise: { name: "Plank", loadType: "bodyweight", timed: true, perSide: false, pattern: "core_brace" }, body: 0 },
  { name: "loaded hold", exercise: { name: "Weighted plank", loadType: "weight", timed: true, perSide: false, pattern: "core_brace" }, body: 0 },
];
const RANGES = [[4, 6], [5, 8], [8, 12], [10, 15], [15, 25]] as const;

function people(seed: number) {
  const random = randomFrom(seed);
  const between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  const pick = <T,>(list: readonly T[]) => list[between(0, list.length - 1)]!;
  return () => {
    const kind = pick(KINDS);
    const pounds = random() < 0.25;
    const { loadType, timed } = kind.exercise;
    const unit = (value: number) => (pounds ? Math.round(value * LB * 100) / 100 : value);
    const owned = loadType === "bodyweight" || random() < 0.4 ? [] : [...new Set(Array.from({ length: between(1, 5) }, () => unit(between(1, 12) * 5)))];
    const anyLoad = () => (loadType === "bodyweight" ? null : owned.length && random() < 0.75 ? pick(owned) : kind.empty && random() < 0.3 ? 0 : unit(between(1, 24) * 2.5));
    const range = () => { const [low, high] = pick(RANGES); return timed ? { low: low * 5, high: high * 5 } : { low, high }; };
    const [plans, usual] = [[range(), range()], anyLoad()];
    /** A plan with two ranges and a break of three to five weeks, then a few workouts at only one of them */
    const hidden = random() < 0.3 ? between(1, 4) : 0;
    const gaps = pick<[number, number]>([[2, 4], [5, 9], [28, 30], [36, 40], [72, 72]]);
    let days = 0;
    const history: Past[] = Array.from({ length: hidden ? between(hidden + 1, 8) : between(1, 8) }, (_, index) => {
      days += hidden && index === hidden ? between(21, 36) : random() < 0.1 ? between(21, 90) : hidden ? between(2, 5) : between(...gaps);
      const aim = hidden ? plans[index < hidden ? 0 : index % 2]! : pick(plans);
      const load = random() < 0.7 ? usual : anyLoad();
      const middle = between(timed ? 5 : 1, aim.high + (timed ? 30 : 8));
      return { day: ago(days), place: pick(["gym", "home"]), ...aim, targetSets: 3, inReserve: pick([1, 2, 2, 3, 4]), sets: Array.from({ length: between(1, 4) }, () => ({ amount: Math.max(1, middle + between(-2, 1)), loadKg: random() < 0.9 ? load : anyLoad(), inReserve: pick([null, null, 0, 2, 4]), ...(random() < 0.03 && { doubt: "load" }) })) };
    });
    const trained = random() < 0.5 ? history.map(({ day }) => day) : Array.from({ length: 60 }, (_, index) => ago(1 + index * 3));
    const situation: Situation = {
      exercise: kind.exercise, history, place: pick(["gym", "home", undefined]), target: { sets: between(1, 5), ...pick(plans), inReserve: pick([1, 2, 3, 4]) }, owned, units: pounds ? "IMPERIAL" : "METRIC",
      ...(kind.empty ? { least: 0 } : random() < 0.2 && { least: 20 }), ...(random() < 0.2 && { most: 20 }), bodyKg: 70, today: TODAY, lastTrained: trained[0]!, ...(random() < 0.7 && { trained }),
    };
    /** Something nobody should ever be told, to see that it is stopped. */
    const wild: Advice = { kind: "load", reason: "Anything", ready: null, sets: Array.from({ length: situation.target.sets }, () => ({ amount: between(1, timed ? 200 : 40), loadKg: anyLoad() })) };
    return { kind, situation, wild, pounds };
  };
}

/** The first time for this kind of workout since three weeks without the exercise, whatever else was done after them. After six weeks back, newer work decides. */
function firstBack(real: Past[], last: Past, today: string) {
  const time = (day: string) => Date.parse(day) / 86_400_000;
  let later = time(today);
  for (const { day } of real) {
    if (day > last.day && time(today) - later < 42 && later - time(day) >= 21) return true;
    if (day === last.day) return time(today) - later < 42 && later - time(day) >= 21;
    later = time(day);
  }
  return false;
}

/** What is wrong with a suggestion, judged only by what was done. */
function wrong({ kind, situation, pounds }: { kind: Kind; situation: Situation; pounds: boolean }, sets: Advice["sets"], today = TODAY) {
  const { history, owned, place, target, exercise: { timed } } = situation;
  const real = history.map((past) => ({ ...past, sets: past.sets.filter((set) => !("doubt" in set)) })).filter((past) => past.sets.length);
  const near = pounds ? 0.3 : 0.15;
  const heavy = (load: number | null) => (kind.help ? Math.max(10, 70 - (load ?? 0)) : (load ?? 0) + kind.body);
  const done = real.flatMap((past) => past.sets);
  for (const { amount, loadKg } of sets) {
    if (!Number.isInteger(amount) || amount < 1) return "not a whole number";
    if (loadKg !== null && loadKg < 0) return "below nothing";
    if (loadKg !== null && owned.length && !owned.some((item) => Math.abs(item - loadKg) < near)) return "not owned";
    if (!done.length) continue;
    const more = timed ? 5 : 1;
    const most = Math.max(...done.map((set) => set.amount));
    if (loadKg === null) { if (amount > Math.max(most + more, timed ? Math.ceil(most * 1.1) : 0)) return "more than one step in reps"; continue; }
    const loaded = done.filter((set) => set.loadKg !== null);
    if (!loaded.length) continue;
    // One step: the next weight that is there, or one click on the drum.
    const step = (load: number) => { const next = owned.filter((item) => (kind.help ? item < load - near : item > load + near)).sort((a, b) => (kind.help ? b - a : a - b))[0]; return owned.length ? heavy(next ?? load) : heavy(load) + (pounds ? 5 * LB : 2.5); };
    const shown = Math.max(...loaded.map((set) => set.amount >= amount - more ? step(set.loadKg!) : timed ? (Math.ceil(set.amount * 1.1) >= amount ? heavy(set.loadKg) : 0) : Math.min(heavy(set.loadKg), (heavy(set.loadKg) * (33 + set.amount)) / (30 + amount))));
    if (heavy(loadKg) > shown + near) return "more than one step up";
    // A harder band is one step too, but only for far fewer reps.
    const slack = kind.name === "band" && loaded.some((set) => loadKg <= set.loadKg! * 2 + near && amount * 1.5 <= set.amount);
    if (!timed && !slack && !loaded.some((set) => heavy(loadKg) * (30 + amount) <= (heavy(set.loadKg) + near) * (33 + set.amount))) return "more than anyone could after those sets";
    // The newest normal workout like this one, in this place.
    const here = real.filter((past) => !place || past.place === place);
    const normal = here.filter((past) => past.inReserve < 4);
    const last = normal.find((past) => past.low === target.low && past.high === target.high) ?? normal[0] ?? here[0] ?? real[0]!;
    const spent = [last, here[0], here.find((past) => past.inReserve < 4)].some((past) => past?.sets.some((set) => set.inReserve === 0));
    // After three weeks off, no more than the newest normal workouts showed, here or anywhere.
    const newest = [real.find((past) => past.inReserve < 4), here.find((past) => past.inReserve < 4)].flatMap((past) => past?.sets.filter((set) => set.loadKg !== null) ?? []);
    if (real[0]!.day <= addDays(today, -21) && newest.length && !timed && !newest.some((set) => heavy(loadKg) * (30 + amount) <= (heavy(set.loadKg) + near) * (30 + set.amount))) return "more than the newest workout after a break";
    const old = last.day <= addDays(today, -21) && !firstBack(real, last, today);
    const loads = [last, ...(old ? here.filter((past) => past.inReserve < 4).slice(0, 1) : [])].flatMap(({ sets }) => sets).flatMap((set) => (set.loadKg === null ? [] : [heavy(set.loadKg)]));
    if (loads.length && (firstBack(real, last, today) || spent) && heavy(loadKg) > Math.max(...loads) + near) return "harder after nothing left or a break";
  }
  return null;
}

describe("every suggestion, for every kind of person", { timeout: 600_000 }, () => {
  it("is safe, online and later on without a connection", () => {
    const next = people(SEED);
    const kinds = new Map<string, number>();
    let [kept, hidden] = [0, 0];
    const branches = new Map<string, number>();
    for (let run = 0; run < RUNS; run++) {
      const person = next();
      const advice = suggest(person.situation);
      for (const { from, sets } of [{ from: TODAY, sets: advice.sets }, ...(run % 5 ? [] : suggestLater(person.situation).map((later) => ({ from: later.from, sets: later.next.sets })))]) {
        const problem = wrong(person, sets, from);
        if (problem) throw new Error(`${person.kind.name}, ${problem}: ${JSON.stringify(sets[0])} ${advice.kind} ${advice.reason} ${JSON.stringify(person.situation)}`);
      }
      if (advice.reason.length > 72) throw new Error(advice.reason);
      kinds.set(person.kind.name, (kinds.get(person.kind.name) ?? 0) + 1);
      if (advice.reason === KEPT) kept++;
      if (/since your break|weeks off/.test(advice.reason)) hidden++;
      // What a phone says without a connection is what the server would say that day.
      if (run % 10 === 0) { const later = suggestLater(person.situation); for (let days = 1; days < 90; days++) { const today = addDays(TODAY, days); const [phone, server] = [later.findLast(({ from }) => from <= today)?.next ?? advice, suggest({ ...person.situation, today })]; if (JSON.stringify(phone.sets) !== JSON.stringify(server.sets)) throw new Error(`differs after ${days} days: ${JSON.stringify(phone)} ${JSON.stringify(server)} ${JSON.stringify(person.situation)}`); } }
      branches.set(advice.kind, (branches.get(advice.kind) ?? 0) + 1);
    }
    expect(kinds.size).toBe(KINDS.length);
    expect([...branches.keys()].sort()).toEqual(["check", "first", "less", "load", "recovery", "repeat", "reps", "return"]);
    expect(hidden).toBeGreaterThan(RUNS / 50);
    // The rules themselves should be right nearly always, also for histories this odd.
    if (process.env.RUNS) console.log(`kept safe by the last check: ${kept} of ${RUNS}`);
    expect(kept / RUNS).toBeLessThan(0.05);
  });
  it("stays safe when a rule goes wrong, whatever it says", () => {
    const next = people(SEED + 4);
    let changed = 0;
    for (let run = 0; run < RUNS; run++) {
      const person = next();
      const advice = keptSafe(person.wild, person.situation);
      const problem = wrong(person, advice.sets);
      if (problem) throw new Error(`${person.kind.name}, ${problem}: ${JSON.stringify(person.wild.sets[0])} became ${JSON.stringify(advice.sets[0])} ${JSON.stringify(person.situation)}`);
      if (advice !== person.wild) changed++;
      // What is already safe is left alone.
      if (keptSafe(advice, person.situation) !== advice) throw new Error(`changed twice: ${JSON.stringify(advice.sets)} ${JSON.stringify(person.situation)}`);
    }
    expect(changed).toBeGreaterThan(RUNS / 3);
  });
});
