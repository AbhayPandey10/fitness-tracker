import { appendFileSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, EQUIPMENT_IDS, type Equipment } from "@/features/exercises/catalog";
import { parseExercises } from "@/features/exercises/parse";
import { generatePlan, isAllowed, LEVEL_CAP } from "@/features/plan/engine";
import type { LibraryExercise, PlanInput } from "@/features/plan/types";
import { tierIndex } from "@/features/exercises/difficulty";
import { harderBy, isHelp } from "@/features/progress/load";
import { findOffer } from "@/features/progress/offers";
import { suggest, type Advice, type Past } from "@/features/progress/progression";
import { KEPT } from "@/features/progress/safeguard";
import { addDays } from "@/lib/days";

/** Made-up people follow their plan for months, doing what the app suggests as far as their strength allows. */

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8"))) as unknown as LibraryExercise[];
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
const gym = EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes("gym"));
const days = (place: "home" | "gym", ...weekdays: number[]) => weekdays.map((weekday) => ({ weekday, place }));
const START = "2030-01-07";

type Person = {
  input: PlanInput; owned: Partial<Record<Equipment, number[]>>; bodyKg: number;
  /** Strength compared with someone ordinary, and how much it grows each week */
  strength: number; grows: number;
  /** Extra tiredness on some days */
  badDay?: (session: number) => number;
  away?: (week: number) => boolean;
  /** Trains here in every second week. Weights from `owned` are at home. */
  otherWeeks?: Pick<PlanInput, "days">;
  /** Does every exercise with a weight at 4 to 6 and at 8 to 12 in turn, as some swaps lead to */
  twoRanges?: boolean;
  /** The app's weekly number of sessions with a rating */
  rates?: boolean;
};
const base: Omit<PlanInput, "days" | "equipment"> = { age: 30, experience: "some", goal: "muscle", priorityGroups: [], minutes: 45, bandKg: [], limitations: [], avoid: [], startsOn: START };
const people: Record<string, Person> = {
  "a beginner with two bands": { input: { ...base, experience: "new", days: days("home", 1, 3, 5), equipment: { home: ["band", "door_anchor", "chair"], gym: [] }, bandKg: [10, 20] }, owned: { band: [10, 20] }, bodyKg: 62, strength: 0.7, grows: 0.012 },
  "a gym lifter": { input: { ...base, experience: "steady", goal: "strength", days: days("gym", 1, 2, 4, 5), equipment: { home: [], gym } }, owned: {}, bodyKg: 82, strength: 1.3, grows: 0.005, rates: true },
  "someone with nothing but the floor": { input: { ...base, experience: "some", days: days("home", 1, 3, 6), equipment: { home: [], gym: [] } }, owned: {}, bodyKg: 70, strength: 0.9, grows: 0.01 },
  "someone who struggles": { input: { ...base, experience: "new", days: days("gym", 2, 5), equipment: { home: [], gym } }, owned: {}, bodyKg: 95, strength: 0.6, grows: 0, rates: true, badDay: (session) => (session % 3 === 0 ? 0.88 : 1) },
  "someone back after five weeks": { input: { ...base, days: days("home", 1, 2, 4, 5), equipment: { home: ["dumbbells", "bench", "pullup_bar", "band"], gym: [] }, bandKg: [15, 30] }, owned: { dumbbells: [5, 7.5, 10, 12.5, 15, 17.5, 20, 25, 30], band: [15, 30] }, bodyKg: 75, strength: 1, grows: 0.008, away: (week) => week >= 7 && week < 12 },
  "someone who trains at home one week and in a gym the next": { input: { ...base, days: days("home", 1, 3, 5), equipment: { home: ["dumbbells", "bench"], gym: ["dumbbells", "bench"] } }, otherWeeks: { days: days("gym", 1, 3, 5) }, owned: { dumbbells: [5, 7.5, 10] }, bodyKg: 78, strength: 1, grows: 0.008 },
  "someone with a heavy and a light day for the same exercise": { input: { ...base, experience: "steady", goal: "strength", days: days("gym", 1, 2, 4, 5), equipment: { home: [], gym } }, twoRanges: true, owned: {}, bodyKg: 80, strength: 1.1, grows: 0.006 },
};

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;
/** How strong someone ordinary is, as the most they could lift once, in kg. Only its size matters here. */
const ordinary = (exercise: LibraryExercise, bodyKg: number) => {
  const big = { squat: 1, hinge: 1.1, hip_extension: 1.2, calf_raise: 1.2, lunge: 0.5, horizontal_push: 0.7, vertical_push: 0.45, horizontal_pull: 0.7, vertical_pull: 0.75 } as Record<string, number>;
  return bodyKg * (big[exercise.pattern] ?? 0.3);
};
/** The most someone could do in one set. */
function most(exercise: LibraryExercise, loadKg: number | null, now: number, bodyKg: number) {
  if (exercise.loadType === "weight" && loadKg && !exercise.timed) return 30 * ((ordinary(exercise, bodyKg) * now) / loadKg - 1);
  const top = exercise.high * 1.25 * now * (1 - Math.max(0, exercise.score - 20) / 120);
  if (isHelp(exercise)) return top * (1 + (loadKg ?? 0) / bodyKg);
  return loadKg ? top * (1 - (loadKg - 15) / 60) : top;
}

type Note = { week: number; exercise: LibraryExercise; advice: Advice; before: Past | undefined; elsewhere?: Past; done: Past; could: number };
function live(person: Person, months = 24) {
  const notes: Note[] = [];
  const changes: string[] = [];
  const histories = new Map<string, Past[]>();
  let last: string | null = null;
  let session = 0;
  for (let round = 0; round * 12 < months; round++) {
    const [plan, other] = [person.input, { ...person.input, ...person.otherWeeks }].map((input) => generatePlan({ ...input, startsOn: addDays(START, round * 84) }, library));
    const workouts = plan!.workouts.map((workout, index) => (workout.week % 2 ? workout : other!.workouts[index]!));
    const swapped = new Map<string, string>();
    for (const workout of workouts) {
      const week = round * 12 + workout.week;
      if (person.away?.(week)) continue;
      session++;
      const now = person.strength * (1 + person.grows * week) * (person.badDay?.(session) ?? 1) * (person.away && week >= 12 && week < 16 ? 0.9 : 1);
      const ids = new Set(workout.exercises.map((item) => swapped.get(item.exerciseId) ?? item.exerciseId));
      for (const planned of workout.exercises) {
        const exercise = byId.get(swapped.get(planned.exerciseId) ?? planned.exerciseId)!;
        const history = histories.get(exercise.id) ?? [];
        const [low, high] = person.twoRanges && exercise.loadType === "weight" && !exercise.timed ? (session % 2 ? [4, 6] : [8, 12]) : exercise.id === planned.exerciseId ? [planned.low, planned.high] : [exercise.low, exercise.high];
        const target = { ...planned, low, high };
        const loaded = exercise.needs.flatMap((need) => need.split("/")).find((item) => EQUIPMENT[item as Equipment].load === exercise.loadType) as Equipment | undefined;
        const owned = (workout.place === "home" || !person.otherWeeks ? loaded && person.owned[loaded] : undefined) ?? [];
        const advice = suggest({ exercise, history, place: workout.place, target, owned, units: "METRIC", bodyKg: person.bodyKg, today: workout.day, lastTrained: last, ...(loaded === "barbell" && { least: 20 }), ...(loaded === "backpack" && { most: 20 }) });
        // The first time, people find a weight they could do a few more with.
        const free = exercise.loadType === "weight" ? Math.max(1, Math.round((ordinary(exercise, person.bodyKg) * now) / (1 + (target.high + 3) / 30) / 2.5) * 2.5) : exercise.loadType === "assist" ? 30 : null;
        const done: Past = { day: workout.day, place: workout.place, targetSets: target.sets, low: target.low, high: target.high, inReserve: target.inReserve, sets: advice.sets.map((set, index) => {
          const loadKg = set.loadKg ?? (owned.length ? set.loadKg : free);
          const could = Math.max(1, Math.floor(most(exercise, loadKg, now, person.bodyKg) * (1 - index * 0.04)));
          const amount = Math.min(set.amount, could);
          return { amount, loadKg, inReserve: person.rates && index === advice.sets.length - 1 ? Math.min(4, could - amount) : null };
        }) };
        notes.push({ week, exercise, advice, before: history.find((past) => past.inReserve < 4 && past.place === workout.place && (!person.twoRanges || past.low === low)), elsewhere: history.find((past) => past.inReserve < 4 && past.place !== workout.place), done, could: most(exercise, done.sets[0]!.loadKg, now, person.bodyKg) });
        histories.set(exercise.id, [done, ...history].slice(0, 16));
        if (advice.ready && target.inReserve < 4) {
          const offer = findOffer(advice.ready, exercise, library, { input: person.input, place: workout.place, exclude: ids, declined: new Set() });
          if (offer) { swapped.set(planned.exerciseId, offer.to); changes.push(`${offer.direction}: ${offer.fromName} > ${offer.toName}`); }
        }
      }
      last = workout.day;
    }
  }
  return { notes, changes, histories };
}
const lives = new Map(Object.entries(people).map(([name, person]) => [name, live(person)]));
/** The most a set says someone could lift once. */
const size = (past: Past, exercise: LibraryExercise, bodyKg: number) => { const best = past.sets.map(({ amount, loadKg }) => (exercise.loadType === "weight" ? (loadKg ?? 0) : isHelp(exercise) ? bodyKg - (loadKg ?? 0) : 10 + (loadKg ?? 0)) * (1 + amount / 30)); return Math.max(...best); };

describe.each(Object.keys(people))("months of training: %s", (name) => {
  const person = people[name]!;
  const { notes, changes } = lives.get(name)!;

  it("keeps every step small", () => {
    for (const { advice, before, elsewhere, exercise } of notes) {
      // Doing what was already done in the other place is no step.
      if (elsewhere && advice.sets[0]!.loadKg === elsewhere.sets[0]!.loadKg) continue;
      const [next, was] = [advice.sets[0]!.loadKg, before && [...before.sets].sort((a, b) => harderBy(b.loadKg, a.loadKg, isHelp(exercise)))[0]!.loadKg];
      if (next === null || !was || harderBy(next, was, isHelp(exercise)) <= 0) continue;
      const more = isHelp(exercise) ? (person.bodyKg - next) / (person.bodyKg - was) : next / was;
      expect(more, `${exercise.name}: ${was} to ${next}. ${advice.reason}`).toBeLessThanOrEqual(exercise.loadType === "band" ? 2 : was < 10 ? 1.5 : 1.26);
    }
  });
  it("never runs away from what the person can do", () => {
    const missed = notes.filter(({ advice, done }) => advice.kind !== "first" && done.sets.some((set) => set.amount < done.low) && done.inReserve < 4);
    expect(missed.length / notes.length).toBeLessThan(name === "someone who struggles" ? 0.2 : 0.12);
    for (const { advice, could, exercise } of notes) if (advice.kind !== "first") expect(advice.sets[0]!.amount, `${exercise.name}: ${advice.reason}`).toBeLessThanOrEqual(Math.max(could * 1.45, could + 5));
  });
  it("only ever uses what the person owns and is allowed", () => {
    const cap = LEVEL_CAP[person.input.experience];
    for (const { exercise, advice, done } of notes) {
      const place = done.place as "home" | "gym";
      expect(isAllowed(exercise, person.input, new Set(person.input.equipment[place]))).toBe(true);
      expect(tierIndex(exercise.tier)).toBeLessThanOrEqual(cap);
      const own = exercise.loadType === "band" ? person.owned.band : exercise.needs.some((need) => need.includes("dumbbells")) ? person.owned.dumbbells : undefined;
      if (own && !(person.otherWeeks && place === "gym") && advice.sets[0]!.loadKg !== null) expect(own).toContain(advice.sets[0]!.loadKg);
    }
  });
  it("gives one short true reason each time", () => {
    for (const { advice } of notes) {
      expect(advice.reason.length, advice.reason).toBeLessThanOrEqual(70);
      expect(advice.reason).not.toMatch(/undefined|NaN|null|\.\.| {2}/);
      expect(advice.sets.every((set) => Number.isInteger(set.amount) && set.amount >= 1)).toBe(true);
    }
  });
  it("moves forward when there is room to, and holds when there isn't", () => {
    const first = new Map<string, number>();
    const final = new Map<string, number>();
    const times = new Map<string, number>();
    for (const { exercise, done } of notes) if (done.inReserve < 4) {
      const now = size(done, exercise, person.bodyKg);
      if (!first.has(exercise.id)) first.set(exercise.id, now);
      final.set(exercise.id, now);
      times.set(exercise.id, (times.get(exercise.id) ?? 0) + 1);
    }
    const ratios = [...final].filter(([id]) => times.get(id)! >= 8).map(([id, now]) => now / first.get(id)!).sort((a, b) => a - b);
    expect(ratios.length).toBeGreaterThan(2);
    const middle = ratios[Math.floor(ratios.length / 2)]!;
    if (process.env.SHOW) appendFileSync(process.env.SHOW, `${name} ${JSON.stringify([ { middle: middle.toFixed(2), least: ratios[0]!.toFixed(2), most: ratios.at(-1)!.toFixed(2), exercises: final.size }, [...new Set(changes)], Object.entries(Object.groupBy(notes, (note) => note.advice.kind)).map(([kind, list]) => `${kind} ${list!.length}`).join(", "), [...final].map(([id, now]) => `${id} ${(now / first.get(id)!).toFixed(2)} x${times.get(id)}`)])}\n`);
    // A few bad days must not send anyone down step by step.
    expect(ratios[0]!).toBeGreaterThan(0.9);
    if (name === "someone who struggles") expect(middle).toBeLessThan(1.25);
    else expect(middle).toBeGreaterThan(1.03);
    // Someone who starts with their lightest dumbbells has a lot of catching up to do. Everyone else climbs slowly.
    expect(ratios.at(-1)!).toBeLessThan(person.owned.dumbbells ? 3 : 2);
  });
});

it("starts lighter after five weeks away and is soon back", () => {
  const { notes } = lives.get("someone back after five weeks")!;
  // Two different workouts take turns, so the second one is also the first time back for its exercises.
  const seen = new Set<string>();
  const back = notes.filter(({ week, before, exercise }) => week >= 12 && before && !seen.has(exercise.id) && seen.add(exercise.id) && daysBetween(before.day, notes.find((note) => note.week >= 12 && note.exercise === exercise)!.done.day) >= 35);
  expect(new Set(back.map(({ done }) => done.day)).size).toBeGreaterThan(1);
  expect(back.length).toBeGreaterThan(6);
  for (const { advice, before } of back) {
    expect(advice.kind).toBe("return");
    const [next, was] = [advice.sets[0]!, before!.sets[0]!];
    expect((next.loadKg ?? 0) < (was.loadKg ?? 0) || next.amount < Math.max(...before!.sets.map((set) => set.amount))).toBe(true);
  }
});
it("keeps climbing in the gym when the weeks in between are light ones at home", () => {
  const { notes } = lives.get("someone who trains at home one week and in a gym the next")!;
  const shared = [...new Set(notes.map(({ exercise }) => exercise))].filter((exercise) => exercise.loadType === "weight" && ["home", "gym"].every((place) => notes.filter((note) => note.exercise === exercise && note.done.place === place && note.done.inReserve < 4).length >= 3));
  expect(shared.length).toBeGreaterThan(2);
  for (const exercise of shared) {
    const gym = notes.filter((note) => note.exercise === exercise && note.done.place === "gym" && note.done.inReserve < 4);
    for (const { advice, before } of gym) if (before && advice.kind !== "less" && advice.kind !== "return") expect(advice.sets[0]!.loadKg!, `${exercise.name}: ${advice.reason}`).toBeGreaterThanOrEqual(before.sets[0]!.loadKg!);
    expect(size(gym.at(-1)!.done, exercise, 78), exercise.name).toBeGreaterThan(size(gym[0]!.done, exercise, 78));
    expect(Math.max(...notes.filter((note) => note.exercise === exercise && note.done.place === "home").map(({ advice }) => advice.sets[0]!.loadKg!))).toBeLessThanOrEqual(10);
  }
});
it("never needs the last safety check when people train normally", () => {
  const kept = [...lives].flatMap(([name, { notes }]) => notes.filter(({ advice }) => advice.reason === KEPT).map(({ exercise, done, before }) => `${name}: ${exercise.name} ${JSON.stringify(before?.sets)} ${JSON.stringify(done.sets)}`));
  expect(kept).toEqual([]);
});
it("offers harder versions to people who can't add weight", () => {
  const { changes } = lives.get("someone with nothing but the floor")!;
  expect(changes.filter((change) => change.startsWith("harder")).length).toBeGreaterThan(0);
  expect(changes.length).toBeLessThan(25);
});
it("gives the same answer to the same logs", () => expect(live(people["a gym lifter"]!, 12).notes).toEqual(live(people["a gym lifter"]!, 12).notes));
