import { expect, it } from "vitest";
import type { Past, Situation } from "@/features/progress/progression";
import { suggest, suggestLater } from "@/features/progress/progression";
import { addDays, type Day } from "@/lib/days";
import { randomFrom } from "./random";

/**
 * Months of training by random people whose real strength is known here, but not to the suggestions.
 * It grows slowly, falls in breaks and sometimes falls without one, as in an illness. They do what they are asked as far as they can.
 * Set LIVES and SEED to try more of them.
 */
const [LIVES, SEED] = [Number(process.env.LIVES ?? 1500), Number(process.env.SEED ?? 1)];
const BODY = 70;
const RANGES = [{ low: 8, high: 12 }, { low: 5, high: 8 }];
const KINDS: { exercise: Situation["exercise"]; lifted: (load: number) => number }[] = [
  { exercise: { name: "Bench press", loadType: "weight", timed: false, perSide: false, pattern: "horizontal_push" }, lifted: (load) => load },
  { exercise: { name: "T-bar row", loadType: "weight", timed: false, perSide: false, pattern: "horizontal_pull", bar: 10 }, lifted: (load) => load + 10 },
  { exercise: { name: "Machine-assisted pull-up", loadType: "assist", timed: false, perSide: false, pattern: "vertical_pull" }, lifted: (load) => Math.max(10, BODY - load) },
];
/** What is left of someone's strength after so many days off. */
const afterBreak = (days: number) => (days >= 70 ? 0.72 : days >= 35 ? 0.82 : 0.91);

it("never asks for clearly more than people can do, whatever happens to them", { timeout: 600_000 }, () => {
  const random = randomFrom(SEED);
  const whole = (from: number, to: number) => from + Math.floor(random() * (to - from + 1));
  let [asked, tooMuch, afterFailing, compared] = [0, 0, 0, 0];
  for (let life = 0; life < LIVES; life++) {
    const { exercise, lifted } = KINDS[random() < 0.5 ? 0 : random() < 0.5 ? 1 : 2]!;
    const help = exercise.loadType === "assist";
    /** The most they could do once, all in */
    let strength = help ? whole(60, 90) : exercise.bar ? whole(30, 110) : whole(40, 140);
    const best = strength;
    const [twoRanges, twoPlaces, rates, trainsOther] = [random() < 0.6, !help && !exercise.bar && random() < 0.4, random() < 0.7, random() < 0.5];
    const home = twoPlaces ? [10, 15, 20, 30, 40].filter(() => random() < 0.7) : [];
    const breaks = random() < 0.5 ? 0.03 : 0.12;
    let history: Past[] = [];
    let trained: Day[] = [];
    let today: Day = "2029-01-01";
    /** Workouts since they got weaker without a break. Until the first one, nobody can know. */
    let sinceWeaker = 9;
    for (let index = whole(20, 40); index > 0; index--) {
      const gap = random() < breaks ? whole(21, 80) : whole(2, 5);
      const start = today;
      today = addDays(today, gap);
      if (gap >= 21) {
        strength *= afterBreak(gap);
        if (trainsOther) for (let day = 3; day < gap; day += 3) trained = [addDays(start, day), ...trained];
      } else if (random() < 0.04) { strength *= 0.8; sinceWeaker = 0; }
      else strength = Math.min(best, strength * 1.015);
      const place = twoPlaces && random() < 0.5 ? "home" : "gym";
      const range = RANGES[twoRanges && random() < 0.5 ? 1 : 0]!;
      const inReserve = random() < 0.08 ? 4 : 2;
      const situation: Situation = { exercise, history: history.slice(0, 16), place, target: { sets: 3, ...range, inReserve }, owned: place === "home" ? home : [], units: "METRIC", ...(exercise.bar && { least: 0 }), bodyKg: BODY, today, lastTrained: trained[0] ?? null, trained };
      const advice = suggest(situation);
      const told = () => `${advice.reason} ${JSON.stringify(advice.sets[0])}, strength ${strength.toFixed(1)}: ${JSON.stringify(situation)}`;
      // Without a load to go by, they choose one they can do about 12 times.
      const load = advice.sets[0]?.loadKg ?? (help ? Math.ceil(Math.max(0, BODY - strength / 1.45) / 2.5) * 2.5 : Math.max(exercise.bar ? 0 : 1, Math.round((strength / 1.45 - (exercise.bar ?? 0)) / 2.5) * 2.5));
      const could = Math.floor(30 * (strength / lifted(load) - 1));
      if (advice.sets[0] && advice.sets[0].loadKg !== null && history.length) {
        const { amount } = advice.sets[0];
        asked++;
        if (amount > could + 1 && sinceWeaker > 1) { tooMuch++; if (process.env.SHOW) console.log(told()); }
        // The first time back is never above what the newest normal workouts showed, whatever went well before those.
        const newest = [history, history.filter((past) => past.place === place)].flatMap((list) => list.find((past) => past.inReserve < 4) ?? []);
        if (gap >= 21 && newest.length) {
          const shown = Math.max(...newest.flatMap(({ sets }) => sets.map((set) => lifted(set.loadKg!) * (30 + set.amount))));
          if (newest.some((past) => past.sets.some((set) => set.amount < past.low || set.inReserve === 0))) afterFailing++;
          if (lifted(load) * (30 + amount) > shown + 4) throw new Error(`more than last time after a break: ${told()}`);
        }
      }
      if (life % 5 === 0 && index % 7 === 0) {
        const later = suggestLater(situation);
        for (const days of [3, 15, 22, 40, 75]) {
          const day = addDays(today, days);
          compared++;
          if (JSON.stringify((later.findLast(({ from }) => from <= day)?.next ?? advice).sets) !== JSON.stringify(suggest({ ...situation, today: day }).sets)) throw new Error(`differs without a connection after ${days} days: ${told()}`);
        }
      }
      if (!advice.sets.length) continue;
      const sets = advice.sets.map((set, position) => {
        const amount = Math.max(1, Math.min(set.amount, could - position));
        return { amount, loadKg: load, inReserve: rates && random() < 0.6 ? Math.min(4, Math.max(0, could - position - amount)) : null };
      });
      history = [{ day: today, place, targetSets: 3, ...range, inReserve, sets }, ...history];
      trained = [today, ...trained];
      sinceWeaker++;
    }
  }
  if (process.env.LIVES) console.log(`asked ${asked}, too much ${tooMuch}, after failing and a break ${afterFailing}, offline ${compared}`);
  expect(afterFailing).toBeGreaterThan(LIVES / 10);
  expect(compared).toBeGreaterThan(LIVES * 2);
  // A few are unavoidable: a second break can cost more than the first, and some people have only one weight.
  expect(tooMuch / asked).toBeLessThan(0.01);
});
