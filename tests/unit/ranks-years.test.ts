import { describe, expect, it } from "vitest";
import { tierIndex } from "@/features/exercises/difficulty";
import { MUSCLE_GROUPS, type MuscleGroup } from "@/features/exercises/catalog";
import { needKg, rankOf, setLevel } from "@/features/ranks/strength";
import { calculateRanks } from "@/features/ranks/ranks";
import { RATINGS, RULES, TIER_YEARS, type RankSex } from "@/features/ranks/config";
import type { RankLog, RankSet } from "@/features/ranks/types";
import { addDays } from "@/lib/days";
import { randomFrom } from "./random";
import { exercise, log, person, set, START } from "./ranks-people";

/** Set SEED to try other lives. */
const SEED = Number(process.env.SEED ?? 100);

/**
 * Made-up people over five years. This checks that the rules behave through real life: recovery weeks, illness, holidays, a long break and typing mistakes.
 * How fast they get stronger is assumed, so it does not prove how long a tier takes.
 */
type Plan = Partial<Record<MuscleGroup, string[]>>;
const GYM: Plan = { chest: ["barbell-bench-press", "dumbbell-bench-press"], back: ["barbell-row", "chest-supported-row"], quads: ["barbell-back-squat", "barbell-front-squat"], hamstrings: ["barbell-rdl", "dumbbell-rdl"], shoulders: ["barbell-overhead-press", "dumbbell-shoulder-press"], biceps: ["barbell-curl", "dumbbell-curl"] };
const HOME: Plan = { chest: ["push-up", "backpack-push-up", "archer-push-up", "one-arm-push-up"], back: ["table-row", "backpack-row", "pull-up", "weighted-pull-up"], quads: ["split-squat", "weighted-bulgarian-split-squat"], hamstrings: ["towel-hamstring-curl", "single-leg-towel-curl", "nordic-curl", "dumbbell-single-leg-rdl"], biceps: ["band-curl", "dumbbell-curl"] };

type Person = { name: string; sex: RankSex; kg: number; plan: Plan; /** Strength at the start and at best, as levels of the scale. The same levels mean the same place among lifters of either sex. */ from: number; best: number; /** Years to get about two thirds of the way */ years: number; perWeek: number };
const PEOPLE: Person[] = [
  { name: "average man, gym", sex: "MALE", kg: 78, plan: GYM, from: 0.95, best: 5.3, years: 2, perWeek: 3 },
  { name: "average woman, gym", sex: "FEMALE", kg: 62, plan: GYM, from: 0.95, best: 5.3, years: 2, perWeek: 3 },
  { name: "average man, home", sex: "MALE", kg: 78, plan: HOME, from: 0.95, best: 5.3, years: 2, perWeek: 3 },
  { name: "average woman, home", sex: "FEMALE", kg: 62, plan: HOME, from: 0.95, best: 5.3, years: 2, perWeek: 3 },
  { name: "gifted man, gym", sex: "MALE", kg: 82, plan: GYM, from: 1.8, best: 7.2, years: 2.8, perWeek: 4 },
  { name: "gifted woman, home", sex: "FEMALE", kg: 60, plan: HOME, from: 1.8, best: 7.2, years: 2.8, perWeek: 4 },
  { name: "busy person, once a week", sex: "MALE", kg: 90, plan: GYM, from: 0.9, best: 3.7, years: 1.5, perWeek: 1 },
];
/** The kg behind a level, as a share of Legendary. */
function shareOf(level: number, group: MuscleGroup, who: Person) {
  const need = (at: number) => (at <= 0 ? 0 : needKg(group, at, who.kg, who.sex));
  const whole = Math.min(6, Math.floor(level));
  return (need(whole) + (level - whole) * (need(whole + 1) - need(whole))) / need(7);
}
const DAYS = 5 * 365;
const ILLNESS = [400, 421], HOLIDAY = [700, 714], BREAK = [1100, 1250];
const away = (day: number, [from, to]: number[]) => day >= from! && day < to!;

/** The hardest set this strength allows, a little below the limit as plans ask. */
function work(id: string, group: MuscleGroup, kgMax: number, who: Person): RankSet | null {
  const item = exercise(id);
  const needs = Array.from({ length: 7 }, (_, index) => needKg(group, index + 1, who.kg, who.sex));
  const at = needs.findIndex((need) => kgMax < need);
  const low = at > 0 ? needs[at - 1]! : 0;
  const level = at < 0 ? 7 + (kgMax / needs[6]! - 1) / 0.3 : at + (kgMax - low) / (needs[at]! - low);
  // Past Gold I a machine or band shows nothing more, so these people move on to other exercises.
  const fits = (amount: number, loadKg: number | null) => { const shown = setLevel(id, group, { amount, loadKg }, item.timed, who.kg, who.sex) ?? 99; return shown <= level && !(RATINGS[id]!.sure === "low" && shown >= RULES.lowSureMost); };
  let best: RankSet | null = null;
  if (item.loadType === "bodyweight") for (let reps = 1; reps <= 25 && fits(reps, null); reps++) best = set(reps);
  else for (let kg = 0; kg <= 260 && fits(10, kg); kg += kg < 20 ? 1 : 2.5) best = set(10, kg);
  return best;
}

function live(who: Person, seed: number) {
  const next = randomFrom(seed);
  const logs: RankLog[] = [];
  const gap = 7 / who.perWeek;
  for (let index = 0, day = 0; day < DAYS; index++, day = Math.round(index * gap)) {
    if ([ILLNESS, HOLIDAY, BREAK].some((gone) => away(day, gone))) continue;
    const recovery = Math.floor(day / 7) % 4 === 3;
    const bad = next() < 0.06;
    const form = (recovery ? 0.65 : bad ? 0.75 : 0.93 + next() * 0.07) * (day >= BREAK[1]! && day < BREAK[1]! + 60 ? 0.85 : 1);
    const sets: Record<string, RankSet[]> = {};
    for (const [group, ids] of Object.entries(who.plan) as [MuscleGroup, string[]][]) {
      const [from, best] = [shareOf(who.from, group, who), shareOf(who.best, group, who)];
      const share = from + (best - from) * (1 - Math.exp(-day / 365 / who.years));
      const possible = ids.flatMap((id) => { const found = work(id, group, share * form * needKg(group, 7, who.kg, who.sex), who); return found ? [{ id, found }] : []; }).slice(-2);
      const use = possible[index % possible.length];
      if (use) sets[use.id] = [use.found, { ...use.found, amount: Math.max(1, use.found.amount - 1) }];
    }
    if (index === 50) sets["barbell-bench-press"] = [set(10, 720, true)];
    logs.push(log(day, sets));
  }
  return logs;
}

describe("five years", () => {
  const lines: string[] = [];
  for (const [index, who] of PEOPLE.entries()) it(who.name, () => {
    const logs = live(who, SEED + index);
    const input = person(logs, { sex: who.sex, weights: [{ day: START, kg: who.kg }], today: addDays(START, DAYS) });
    const ranks = calculateRanks(input);
    const groups = Object.keys(who.plan) as MuscleGroup[];
    const first = (level: number) => groups.map((group) => ranks.groups[group].history.find((item) => item.level >= level)?.day).map((day) => (day ? (Date.parse(day) - Date.parse(START)) / 86_400_000 / 365 : Infinity)).sort((a, b) => a - b)[Math.floor(groups.length / 2)]!;
    lines.push(`${who.name}: ${[1, 2, 3, 4, 5, 6, 7].map((level) => `${rankOf(level).tier} ${first(level) === Infinity ? "-" : first(level).toFixed(1)}`).join(", ")}; now ${groups.map((group) => `${group} ${ranks.groups[group].current?.label} (${ranks.groups[group].why.map((item) => `${item.exerciseId} ${item.loadKg ?? ""}x${item.amount}=${item.level.toFixed(2)}`).join(", ")})`).join(", ")}`);

    for (const group of groups) {
      const rank = ranks.groups[group];
      expect(rank.current, group).not.toBeNull();
      expect(rank.leftOut.typos).toBe(group === "chest" ? 1 : 0);
      // The only falls are in and straight after the long break.
      for (const item of rank.history) if (!item.up) {
        expect(item.day >= addDays(START, BREAK[0]! + 50), `${group} fell on ${item.day}`).toBe(true);
        expect(item.day <= addDays(START, BREAK[1]! + 10), `${group} fell on ${item.day}`).toBe(true);
      }
      // Everyone is back where they were within the year after it.
      expect(rank.current!.level).toBeGreaterThanOrEqual(rank.highest!.level - 1e-9);
      // Five ordinary years are never enough for Legendary.
      if (who.best < 7) expect(tierIndex(rank.highest!.tier), group).toBeLessThan(tierIndex("legendary"));
    }
    for (const group of MUSCLE_GROUPS) if (who.best < 7) expect(ranks.groups[group].highest?.tier).not.toBe("legendary");
    if (who.best > 7) expect(first(7)).toBeGreaterThan(4);
    // The times people are shown must agree with what an average person here does, or say longer.
    if (who.name.startsWith("average")) for (let level = 1; level <= 4; level++) {
      const [least, most] = TIER_YEARS[level]!;
      expect(first(level), `${who.name} ${rankOf(level).tier}`).toBeGreaterThanOrEqual(least);
      expect(first(level), `${who.name} ${rankOf(level).tier}`).toBeLessThanOrEqual(most!);
    }
  });

  it("gives home and gym close ranks for the same strength", () => {
    for (const [gym, home] of [[0, 2], [1, 3]] as const) {
      const ranks = [PEOPLE[gym]!, PEOPLE[home]!].map((who, index) => calculateRanks(person(live(who, SEED + 200 + index), { sex: who.sex, weights: [{ day: START, kg: who.kg }], today: addDays(START, DAYS) })));
      for (const group of ["chest", "back", "quads", "hamstrings", "biceps"] as const) expect(Math.abs(ranks[0]!.groups[group].current!.level - ranks[1]!.groups[group].current!.level), `${group} ${PEOPLE[home]!.name}`).toBeLessThan(0.67);
    }
  });

  it("prints the years to each tier when asked", () => {
    if (process.env.SHOW_RANKS) process.stdout.write(`${lines.join("\n")}\n`);
    expect(lines).toHaveLength(PEOPLE.length);
  });
});
