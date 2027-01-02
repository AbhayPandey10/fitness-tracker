import { describe, expect, it } from "vitest";
import { MUSCLE_GROUPS, MUSCLES, type MuscleGroup } from "@/features/exercises/catalog";
import { NOT_RATED, RATINGS, RULES, SOURCES, THRESHOLDS, type RankSex } from "@/features/ranks/config";
import { bestThree, calculateRanks, notRatedReason } from "@/features/ranks/ranks";
import { levelOfKg, needKg, nextLevel, rankOf, repsFactor, setLevel } from "@/features/ranks/strength";
import { missingText, nextStepText } from "@/features/ranks/text";
import { suggest } from "@/features/progress/progression";
import type { Advised, Counted, NextStep, RankInput, RankLog } from "@/features/ranks/types";
import { addDays } from "@/lib/days";
import { randomFrom } from "./random";
import { examples, levelAfter } from "./ranks-examples";
import { BEGINNER, exercise, library, log, mains, person, set, setFor, START } from "./ranks-people";

/** Set RUNS and SEED to try many more made-up histories than the usual tests have time for. */
const [RUNS, SEED] = [Number(process.env.RUNS ?? 60), Number(process.env.SEED ?? 7)];
const BENCH = "barbell-bench-press";
const bench = (after: number, amount = 8, kg = 60) => log(after, { "barbell-bench-press": [set(amount, kg)] });
const chest = (input: RankInput) => calculateRanks(input).groups.chest;
const weeks = (count: number, one: (week: number) => RankLog) => Array.from({ length: count }, (_, week) => one(week));
/** Bench and dumbbell press on different days, so the rank rests on two exercises. */
const steady = (count: number, from = 0) => weeks(count, (week) => log(from + week * 7, week % 2 ? { "dumbbell-bench-press": [set(10, 27)] } : { "barbell-bench-press": [set(8, 65)] }));

describe("config", () => {
  it("rates every exercise, or says why not", () => {
    for (const item of library) {
      expect(Boolean(RATINGS[item.id]) !== Boolean(NOT_RATED[item.id]), item.id).toBe(true);
      const rating = RATINGS[item.id];
      if (!rating) continue;
      const groups = item.primary.map((muscle) => MUSCLES[muscle].group) as MuscleGroup[];
      for (const group of Object.keys(rating.of)) expect(groups, item.id).toContain(group);
      // The weight on the screen must be used, and a weight nobody can log must not be needed.
      // In these the dumbbells or bar are only something to hold.
      if (!rating.steps && !["deficit-push-up", "bar-inverted-row"].includes(item.id)) expect(Boolean(rating.load), item.id).toBe(item.loadType !== "bodyweight");
      if (!rating.steps && item.loadType === "band") expect(rating.sure, item.id).toBe("low");
    }
    for (const id of [...Object.keys(RATINGS), ...Object.keys(NOT_RATED)]) expect(exercise(id), id).toBeDefined();
  });

  it("has rising thresholds with a named source", () => {
    for (const group of MUSCLE_GROUPS) {
      const row = THRESHOLDS[group];
      for (const source of row.source) expect(source === "ours" || source in SOURCES).toBe(true);
      for (const sex of ["MALE", "FEMALE"] as const) for (let index = 1; index < 7; index++) expect(row[sex][index]!, `${group} ${sex}`).toBeGreaterThan(row[sex][index - 1]!);
    }
    for (const [id, rating] of Object.entries(RATINGS)) for (const [index, step] of (rating.steps ?? []).entries()) if (index) expect(step[0] > rating.steps![index - 1]![0] && step[1] > rating.steps![index - 1]![1], id).toBe(true);
  });

  it("ranks the harder version of a bodyweight exercise higher for the same reps", () => {
    const order: [MuscleGroup, string[]][] = [
      ["chest", ["wall-push-up", "incline-push-up", "knee-push-up", "push-up", "feet-raised-push-up", "archer-push-up", "one-arm-push-up"]],
      ["back", ["inverted-row-bent", "table-row", "feet-raised-table-row", "pull-up", "archer-pull-up", "one-arm-chin-up"]],
      ["shoulders", ["pike-push-up", "raised-pike-push-up", "handstand-push-up"]],
      ["quads", ["chair-squat", "bodyweight-squat", "split-squat", "bulgarian-split-squat", "pistol-squat"]],
      ["hamstrings", ["towel-slide-out", "towel-hamstring-curl", "single-leg-towel-curl", "nordic-curl"]],
      ["core", ["crunch", "lying-leg-raise", "hanging-leg-raise", "toes-to-bar", "dragon-flag"]],
    ];
    for (const sex of ["MALE", "FEMALE"] as const) for (const [group, ids] of order) {
      const levels = ids.map((id) => setLevel(id, group, { amount: 8, loadKg: null }, false, 70, sex)!);
      for (let index = 1; index < levels.length; index++) expect(levels[index]!, `${ids[index]} ${sex}`).toBeGreaterThanOrEqual(levels[index - 1]!);
    }
  });
});

describe("strength", () => {
  it("gives a little more for each rep up to 30", () => {
    expect(repsFactor(10)).toBeCloseTo(1.333, 3);
    for (let reps = 1; reps <= 30; reps++) expect(repsFactor(reps)).toBeGreaterThan(repsFactor(reps - 1));
    expect(repsFactor(13) - repsFactor(12)).toBeLessThan(repsFactor(12) - repsFactor(11));
    expect(repsFactor(60)).toBe(repsFactor(30));
    expect(repsFactor(25, "body")).toBeGreaterThan(repsFactor(25));
  });

  it("starts each tier exactly at its threshold", () => {
    for (const group of MUSCLE_GROUPS) for (const sex of ["MALE", "FEMALE"] as const) for (let level = 1; level <= 7; level++) {
      const kg = needKg(group, level, 68, sex);
      expect(levelOfKg(group, kg, 68, sex)).toBeCloseTo(level, 9);
      expect(rankOf(levelOfKg(group, kg, 68, sex)).tier).toBe(["bronze", "silver", "gold", "platinum", "diamond", "master", "legendary"][level - 1]);
      expect(levelOfKg(group, kg - 0.1, 68, sex)).toBeLessThan(level);
    }
  });

  it("names every division", () => {
    expect([0, 0.34, 0.67, 1, 2.4, 6.99, 7, 7.9].map((level) => rankOf(level).label)).toEqual(["Iron III", "Iron II", "Iron I", "Bronze III", "Silver II", "Master I", "Legendary", "Legendary"]);
    expect(nextLevel(2.4)).toBeCloseTo(8 / 3);
    expect(nextLevel(7.2)).toBeNull();
  });

  it("asks lighter people for less weight but more for each kg they weigh", () => {
    expect(needKg("chest", 7, 60, "MALE")).toBeLessThan(needKg("chest", 7, 90, "MALE"));
    expect(needKg("chest", 7, 60, "MALE") / 60).toBeGreaterThan(needKg("chest", 7, 90, "MALE") / 90);
    expect(needKg("chest", 4, 75, null)).toBeGreaterThan(needKg("chest", 4, 75, "FEMALE"));
    expect(needKg("chest", 4, 75, null)).toBeLessThan(needKg("chest", 4, 75, "MALE"));
  });

  it("counts help from a machine or band as less, not more", () => {
    const pull = (id: string, kg: number) => setLevel(id, "back", { amount: 8, loadKg: kg }, false, 75, "MALE")!;
    expect(pull("machine-assisted-pull-up", 10)).toBeGreaterThan(pull("machine-assisted-pull-up", 30));
    expect(pull("band-assisted-pull-up", 10)).toBeGreaterThan(pull("band-assisted-pull-up", 30));
    expect(pull("machine-assisted-pull-up", 200)).toBe(0);
  });
});

describe("unranked", () => {
  it("needs three workouts and says what is missing", () => {
    for (const count of [0, 1, 2]) {
      const rank = chest(person(weeks(count, (week) => bench(week * 3))));
      expect(rank.current).toBeNull();
      expect(rank.missing.workouts).toBe(3 - count);
      expect(missingText(rank)).toContain(`${3 - count} more workout`);
    }
    const ranked = chest(person(weeks(3, (week) => bench(week * 3))));
    expect(ranked.current?.label).toMatch(/Silver|Gold/);
    expect(missingText(ranked)).toBeNull();
  });

  it("counts workouts, not sets or exercises", () => {
    const one = log(0, { "barbell-bench-press": [set(8, 60), set(8, 60), set(8, 60)], "dumbbell-bench-press": [set(8, 20)], "push-up": [set(20)] });
    expect(chest(person([one])).missing.workouts).toBe(2);
  });

  it("needs three different days", () => {
    const sameDay = [1, 2, 3].map((part) => log(0, { "barbell-bench-press": [set(8, 60)] }, `part-${part}`));
    expect(chest(person(sameDay)).current).toBeNull();
    expect(chest(person(sameDay)).missing.workouts).toBe(2);
    expect(chest(person([...sameDay, bench(1), bench(2)])).current).not.toBeNull();
  });

  it("never ranks a muscle that only helped", () => {
    const ranks = calculateRanks(person(weeks(20, (week) => bench(week * 3))));
    expect(ranks.groups.chest.current).not.toBeNull();
    expect(ranks.groups.triceps.current).toBeNull();
    expect(ranks.groups.shoulders.current).toBeNull();
  });

  it("asks for body weight, and ranks once there is one", () => {
    const logs = steady(4);
    const rank = chest(person(logs, { weights: [] }));
    expect(rank.current).toBeNull();
    expect(missingText(rank)).toContain("your body weight");
    expect(chest(person(logs, { weights: [{ day: addDays(START, 300), kg: 75 }] })).current).not.toBeNull();
  });

  it("uses the middle of both scales when sex is missing, and says so", () => {
    const logs = steady(4);
    const [man, woman, unknown] = (["MALE", "FEMALE", null] as const).map((sex) => calculateRanks(person(logs, { sex })));
    expect(unknown!.notes).toContain("sex");
    expect(unknown!.groups.chest.current!.level).toBeGreaterThan(man!.groups.chest.current!.level);
    expect(unknown!.groups.chest.current!.level).toBeLessThan(woman!.groups.chest.current!.level);
  });
});

describe("what counts", () => {
  it("moves at most a third of a division for one lucky set, however big", () => {
    const logs = steady(8);
    const before = chest(person(logs)).current!.level;
    for (const kg of [70, 90, 200, 650]) {
      const after = chest(person([...logs, bench(60, 8, kg)])).current!.level;
      expect(after - before).toBeLessThanOrEqual(1 / 9 + 1e-9);
    }
    // Two lucky days still lean on the third.
    expect(chest(person([...logs, bench(60, 8, 200), bench(63, 8, 200)])).current!.level - before).toBeLessThanOrEqual(2 / 9 + 1e-9);
    expect(chest(person([...logs, bench(60, 8, 90), bench(63, 8, 90), bench(66, 8, 90)])).current!.level - before).toBeGreaterThan(1);
  });

  it("takes each result from a different day", () => {
    const rank = chest(person(steady(8)));
    expect(rank.why).toHaveLength(3);
    expect(new Set(rank.why.map((item) => item.day)).size).toBe(3);
  });

  it("gives the same rank for one exercise as for several", () => {
    const at = (exerciseId: string, index: number): Counted => ({ logId: `${index}`, day: addDays(START, index), exerciseId, name: "", amount: 1, loadKg: null, timed: false, level: 3, helper: false, sure: "high" });
    expect(bestThree([at("a", 1), at("a", 2), at("a", 3)])!.level).toBe(3);
    expect(bestThree([at("a", 1), at("b", 2), at("c", 3)])!.level).toBe(3);
  });

  it("finds the same best three as trying everything", () => {
    const next = randomFrom(SEED + 4);
    for (let round = 0; round < RUNS * 7; round++) {
      const results = Array.from({ length: 3 + Math.floor(next() * 12) }, (_, index): Counted => ({ logId: `${index}`, day: addDays(START, Math.floor(next() * 6)), exerciseId: "abcd"[Math.floor(next() * 4)]!, name: "", amount: 1, loadKg: null, timed: false, level: Math.round(next() * 70) / 10, helper: next() < 0.25, sure: "high" }));
      let best = -1;
      for (const a of results) for (const b of results) for (const c of results) {
        if (new Set([a.day, b.day, c.day]).size < 3 || [a, b, c].filter((item) => item.helper).length > 1) continue;
        const least = Math.min(a.level, b.level, c.level);
        best = Math.max(best, [a, b, c].reduce((sum, item) => sum + Math.min(item.level, least + RULES.mostAbove), 0) / 3);
      }
      expect(bestThree(results)?.level ?? -1).toBeCloseTo(best, 9);
    }
  });

  it("gives helper muscles only a little", () => {
    const curls = weeks(3, (week) => log(week * 7, { "dumbbell-curl": [set(10, 8)] }));
    const alone = calculateRanks(person(curls)).groups.biceps.current!.level;
    const rows = weeks(10, (week) => log(week * 7 + 1, { "barbell-row": [set(8, 80)] }));
    const mixed = calculateRanks(person([...curls, ...rows])).groups.biceps;
    expect(mixed.current!.level).toBeGreaterThan(alone);
    expect(mixed.why.filter((item) => item.helper)).toHaveLength(1);
    expect(mixed.current!.level).toBeLessThan(calculateRanks(person([...curls, ...rows])).groups.back.current!.level - 1);
  });

  it("leaves out sets that look mistyped until they are confirmed", () => {
    const logs = steady(6);
    const odd = (typo: boolean) => chest(person([...logs, log(50, { "barbell-bench-press": [set(8, 650, typo)] })]));
    expect(odd(true).current!.level).toBe(chest(person(logs)).current!.level);
    expect(odd(true).leftOut.typos).toBe(1);
    expect(odd(false).current!.level).toBeGreaterThan(odd(true).current!.level);
    // A workout with nothing but doubtful sets doesn't count towards the three.
    expect(chest(person([bench(0), bench(3), log(6, { "barbell-bench-press": [set(8, 650, true)] })])).missing.workouts).toBe(1);
  });

  it("says when a weight or an exercise can't be used", () => {
    const mine = { ...exercise("push-up"), id: "mine", name: "My press" };
    const logs = weeks(3, (week) => log(week * 7, { "barbell-bench-press": [set(8, null)], mine: [set(8, 50)] }));
    const rank = chest(person(logs, { exercises: [...library, mine] }));
    expect(rank.current).toBeNull();
    expect(rank.leftOut).toEqual({ typos: 0, noLoad: 3, notRated: [{ exerciseId: "mine", name: expect.any(String), reason: notRatedReason("mine") }] });
    expect(notRatedReason("mine")).toContain("added yourself");
    expect(notRatedReason("burpee")).toContain("fitness");
  });

  it("stops bands, cables and machines at Gold I, whatever the weight", () => {
    for (const [id, rating] of Object.entries(RATINGS)) if (rating.sure === "low") for (const group of Object.keys(rating.of) as MuscleGroup[]) expect(setLevel(id, group, { amount: 30, loadKg: RATINGS[id]!.steps || (rating as { load?: number }).load! > 0 ? 1000 : 0 }, exercise(id).timed, 75, "MALE"), id).toBeLessThan(4);
    const rank = calculateRanks(person(weeks(12, (week) => log(week * 7, { "leg-press": [set(12, 900)], "leg-extension": [set(12, 300)] })))).groups.quads;
    expect(rank.current!.label).toBe("Gold I");
    expect(rank.sure).toBe("low");
  });
});

describe("ordinary people", () => {
  it("puts nobody above Silver with a beginner's set, for every exercise and both sexes", () => {
    const missing: string[] = [];
    for (const [sex, kg] of [["MALE", 60], ["MALE", 80], ["FEMALE", 50], ["FEMALE", 60], ["FEMALE", 75]] as [RankSex, number][]) for (const [id, rating] of Object.entries(RATINGS)) {
      const item = exercise(id);
      // Nobody does these in their first weeks.
      const loads = BEGINNER[id];
      if (item.strength >= 3 && !loads) continue;
      if (item.loadType !== "bodyweight" && id !== "bar-inverted-row" && !loads) { missing.push(id); continue; }
      // The plan's lowest reps, but few women start with eight full push-ups. Assisted pull-ups start with help of about half the body.
      const one = set(loads ? (item.timed ? 30 : 12) : id === "push-up" && sex === "FEMALE" ? 5 : item.low, loads ? (/assisted/.test(id) ? kg * 0.55 : loads[sex === "MALE" ? 0 : 1]) : null);
      for (const group of Object.keys(rating.of) as MuscleGroup[]) expect(setLevel(id, group, one, item.timed, kg, sex), `${id} ${group} ${sex} ${kg} kg: ${one.loadKg} x ${one.amount}`).toBeLessThan(3);
    }
    expect(missing).toEqual([]);
  });

  it("counts one end of the bar for landmine and T-bar moves, and compares them only roughly", () => {
    const woman = (id: string, group: MuscleGroup, amount: number, kg: number) => setLevel(id, group, { amount, loadKg: kg }, false, 60, "FEMALE")!;
    // An empty bar is where people start.
    expect(woman("landmine-press", "shoulders", 12, 0)).toBeGreaterThan(0.5);
    expect(woman("landmine-press", "shoulders", 12, 0)).toBeLessThan(2);
    expect(woman("t-bar-row", "back", 12, 0)).toBeGreaterThan(0);
    for (const id of ["landmine-press", "t-bar-row"]) expect(RATINGS[id]!.sure, id).toBe("low");
    expect(rankOf(woman("t-bar-row", "back", 10, 60)).tier).toBe("gold");
  });

  it("ranks one weight on one leg like one in each hand on two", () => {
    for (const [sex, kg] of [["FEMALE", 60], ["MALE", 80]] as const) for (const load of [8, 12, 24]) {
      const at = (id: string) => setLevel(id, "hamstrings", { amount: 10, loadKg: load }, false, kg, sex)!;
      expect(at("dumbbell-single-leg-rdl"), `${sex} ${load}`).toBeLessThan(at("dumbbell-rdl") + 1.1);
      expect(at("dumbbell-single-leg-rdl")).toBeLessThan(3.01);
    }
  });

  it("puts the people in the studies in Silver", () => {
    const tier = (level: number | null) => rankOf(level!).tier;
    // College students' best single pull-up, body weight included: 1.16 and 0.73 times body weight.
    expect(tier(levelOfKg("back", 1.16 * 80, 80, "MALE"))).toBe("silver");
    expect(tier(levelOfKg("back", 0.73 * 62, 62, "FEMALE"))).toBe("silver");
    // The middle adult in the heel raise study.
    expect(tier(setLevel("single-leg-calf-raise", "calves", { amount: 24, loadKg: null }, false, 78, "MALE"))).toBe("silver");
    expect(tier(setLevel("single-leg-calf-raise", "calves", { amount: 21, loadKg: null }, false, 64, "FEMALE"))).toBe("silver");
    // The middle student in the plank study.
    expect(tier(setLevel("plank", "core", { amount: 110, loadKg: null }, true, 81, "MALE"))).toBe("silver");
    expect(tier(setLevel("plank", "core", { amount: 77, loadKg: null }, true, 64, "FEMALE"))).toBe("silver");
  });

  it("gives every example exactly the rank it is shown for, after three days", () => {
    const all = examples();
    expect(all).toHaveLength(198);
    for (const item of all) {
      const name = `${item.sex} ${item.kg} ${item.group} ${item.id} ${item.set.loadKg} x ${item.set.amount}`;
      expect(rankOf(levelAfter(item.group, item.id, item.set, item.sex, item.kg)).label, name).toBe(rankOf(item.tier).label);
      if (!exercise(item.id).timed) expect(item.set.amount, name).toBeLessThanOrEqual(15);
      expect(RATINGS[item.id]!.sure, name).not.toBe("low");
    }
  });
});

describe("edits", () => {
  it("gives the same answer in any order and never changes its input", () => {
    const logs = steady(20);
    const input = person(logs);
    const copy = structuredClone(input);
    const ranks = calculateRanks(input);
    expect(calculateRanks({ ...input, logs: [...logs].reverse() })).toEqual(ranks);
    expect(input).toEqual(copy);
  });

  it("follows edited and deleted logs, the highest rank included", () => {
    const logs = [...steady(8), bench(60, 8, 100), bench(63, 8, 100), log(66, { "dumbbell-bench-press": [set(8, 44)] })];
    const high = chest(person(logs));
    const edited = chest(person(logs.map((item) => (item.day > addDays(START, 55) ? { ...item, exercises: item.exercises.map((one) => ({ ...one, sets: [set(8, one.exerciseId.startsWith("d") ? 27 : 65)] })) } : item))));
    const deleted = chest(person(logs.slice(0, 8), { today: addDays(START, 66) }));
    expect(edited.current!.level).toBeLessThan(high.current!.level);
    expect(deleted.highest!.level).toBeLessThan(high.highest!.level);
    expect(chest(person(logs.slice(0, 2))).current).toBeNull();
    expect(deleted).toEqual(chest(person(steady(8), { today: addDays(START, 66) })));
  });

  it("ignores logs after today", () => {
    expect(chest(person(steady(8), { today: addDays(START, 10) })).current).toBeNull();
  });

  it("uses the body weight of each day, so losing or gaining weight later changes nothing earned", () => {
    const logs = steady(8);
    const before = chest(person(logs));
    const later = { day: addDays(START, 52), kg: 95 };
    expect(chest(person(logs, { weights: [{ day: START, kg: 75 }, later], today: addDays(START, 53) })).current!.level).toBe(before.current!.level);
  });
});

describe("breaks", () => {
  const logs = steady(20);
  const end = logs.at(-1)!.day;
  const level = (days: number, more: Partial<RankInput> = {}) => chest(person(logs, { today: addDays(end, days), ...more })).current!.level;

  it("keeps the rank through short breaks and illness", () => {
    for (const days of [1, 7, 21, 42, 56]) expect(level(days)).toBe(level(0));
  });

  it("drifts down slowly after a long break, and only so far", () => {
    expect(level(84)).toBeCloseTo(level(0) - 1 / 3);
    expect(level(112)).toBeCloseTo(level(0) - 2 / 3);
    for (let days = 57; days < 400; days++) expect(level(days)).toBeLessThanOrEqual(level(days - 1));
    expect(level(1500)).toBeCloseTo(Math.max(0, level(0) - RULES.breakMost));
  });

  it("does not count paused days", () => {
    const pauses = [{ from: addDays(end, 10), to: addDays(end, 100) }, { from: addDays(end, 50), to: addDays(end, 120) }];
    expect(level(150, { pauses })).toBe(level(0));
    expect(level(200, { pauses })).toBeLessThan(level(0));
  });

  it("dates each lost division on the day it was lost, and never moves it", () => {
    const at = (days: number, more: RankLog[] = []) => chest(person([...logs, ...more], { today: addDays(end, days) })).history;
    const all = at(400);
    const falls = all.filter((item) => !item.up);
    expect(falls.length).toBe(RULES.breakMost * 3);
    // The day before each date it was still held.
    for (const fall of falls) {
      const days = (Date.parse(fall.day) - Date.parse(end)) / 86_400_000;
      expect(rankOf(level(days)).label).toBe(fall.label);
      expect(rankOf(level(days - 1)).label).not.toBe(fall.label);
      expect(fall.logId).toBeNull();
    }
    for (const days of [60, 85, 90, 150, 225, 399]) expect(at(days)).toEqual(all.slice(0, at(days).length));
    // Coming back later doesn't date them again.
    expect(at(150, [bench(19 * 7 + 150, 8, 30)])).toEqual(at(150));
  });

  it("keeps the highest rank for ever", () => {
    const rank = chest(person(logs, { today: addDays(end, 1000) }));
    expect(rank.highest!.level).toBeCloseTo(level(0));
    expect(rank.current!.level).toBeLessThan(rank.highest!.level);
    expect(rank.history.at(-1)!.up).toBe(false);
  });

  it("climbs back after three good days, however long the break was", () => {
    for (const gap of [70, 90, 300]) {
      const back = 19 * 7 + gap;
      const fallen = level(gap);
      const light = [0, 2].map((day) => bench(back + day, 8, 40));
      expect(fallen).toBeLessThan(level(0));
      expect(chest(person([...logs, light[0]!])).current!.level).toBeCloseTo(fallen);
      expect(chest(person([...logs, ...light])).current!.level).toBeCloseTo(fallen);
      expect(chest(person([...logs, ...steady(2, back)])).current!.level).toBeCloseTo(fallen);
      expect(chest(person([...logs, ...steady(3, back)])).current!.level).toBeGreaterThan(fallen);
    }
    const back = 20 * 7 + 300;
    const again = chest(person([...logs, ...steady(8, back)])).current!.level;
    expect(again).toBeCloseTo(level(0));
  });

  it("never falls while someone still trains: recovery weeks, bad sessions, months of light work", () => {
    const light = [...logs, ...weeks(40, (week) => bench(140 + week * 14, 5, 30))];
    const results = light.map((_, index) => chest(person(light.slice(0, index + 1))).current?.level ?? 0);
    for (let index = 1; index < results.length; index++) expect(results[index]!).toBeGreaterThanOrEqual(results[index - 1]!);
  });
});

describe("more is never worse", () => {
  const ids = Object.keys(RATINGS);
  it("for any single set", () => {
    for (const id of ids) for (const group of Object.keys(RATINGS[id]!.of) as MuscleGroup[]) for (const sex of ["MALE", "FEMALE", null] as const) {
      const item = exercise(id);
      const help = (RATINGS[id]!.steps ? 0 : (RATINGS[id]!.load ?? 0)) < 0;
      const at = (amount: number, kg: number) => setLevel(id, group, { amount, loadKg: kg }, item.timed, 70, sex)!;
      for (let amount = 1; amount < 40; amount++) expect(at(amount + 1, 20), id).toBeGreaterThanOrEqual(at(amount, 20));
      for (let kg = 0; kg < 200; kg += 5) expect(help ? at(8, kg) - at(8, kg + 5) : at(8, kg + 5) - at(8, kg), id).toBeGreaterThanOrEqual(0);
    }
  });

  it("for whole histories", () => {
    const next = randomFrom(SEED);
    const pick = <T,>(list: readonly T[]) => list[Math.floor(next() * list.length)]!;
    for (let round = 0; round < RUNS; round++) {
      let day = 0;
      const logs = Array.from({ length: 25 }, () => {
        day += 1 + Math.floor(next() * (next() < 0.08 ? 150 : 6));
        return log(day, Object.fromEntries(Array.from({ length: 4 }, () => [pick(ids), [set(1 + Math.floor(next() * 20), Math.round(next() * 80)), set(1 + Math.floor(next() * 20), Math.round(next() * 80))]])));
      });
      const input = person(logs, { sex: pick(["MALE", "FEMALE", null] as const), today: addDays(START, day + Math.floor(next() * 120)) });
      const before = calculateRanks(input).groups;
      const better = structuredClone(input) as { logs: RankLog[] } & RankInput;
      const one = pick(pick(better.logs).exercises);
      const rating = RATINGS[one.exerciseId]!;
      const help = !rating.steps && (rating.load ?? 0) < 0;
      one.sets = one.sets.map((item, index) => (index ? item : next() < 0.5 ? { ...item, amount: item.amount + 3 } : { ...item, loadKg: Math.max(0, item.loadKg! + (help ? -5 : 5)) }));
      const after = calculateRanks(better).groups;
      for (const group of MUSCLE_GROUPS) {
        expect(after[group].current?.level ?? -1, `${group} ${one.exerciseId}`).toBeGreaterThanOrEqual((before[group].current?.level ?? -1) - 1e-9);
        expect(after[group].highest?.level ?? -1).toBeGreaterThanOrEqual((before[group].highest?.level ?? -1) - 1e-9);
      }
    }
  });
});

describe("home and gym", () => {
  it("can both reach every tier, for both sexes and any size", () => {
    const missing: string[] = [];
    for (const place of ["home", "gym"] as const) for (const [sex, kg] of [["MALE", 60], ["MALE", 80], ["MALE", 95], ["FEMALE", 50], ["FEMALE", 60], ["FEMALE", 80]] as const) for (const group of MUSCLE_GROUPS) for (let level = 1; level <= 7; level++) {
      const sets = mains(group, place).flatMap((item) => { const found = setFor(item.id, group, level, kg, sex, place); return found ? [{ id: item.id, found }] : []; }).slice(0, 2);
      if (!sets.length) { missing.push(`${place} ${sex} ${kg} ${group} ${level}`); continue; }
      const logs = weeks(3, (week) => { const use = sets[week % sets.length]!; return log(week * 7, { [use.id]: [use.found] }); });
      expect(calculateRanks(person(logs, { sex, weights: [{ day: START, kg }] })).groups[group].current!.level, `${place} ${sex} ${kg} ${group}`).toBeGreaterThanOrEqual(level - 1e-9);
    }
    expect(missing).toEqual([]);
  });

  it("gives close ranks for the same strength shown either way", () => {
    // A 75 kg man with a 100 kg bench press should manage about 12 push-ups with a 30 kg bag. Our judgement.
    const gym = setLevel("barbell-bench-press", "chest", { amount: 8, loadKg: 78 }, false, 75, "MALE")!;
    const home = setLevel("backpack-push-up", "chest", { amount: 12, loadKg: 30 }, false, 75, "MALE")!;
    expect(Math.abs(gym - home)).toBeLessThan(0.34);
  });
});

describe("next step", () => {
  const today = addDays(START, 16);
  const three = (id: string, sets: ReturnType<typeof set>[]) => [0, 7, 14].map((day) => log(day, { [id]: sets }));
  const advised = (exerciseId: string, more: Partial<Advised> = {}): Advised => ({ exerciseId, kind: "reps", reason: "You did 8 on every set. Aim for 9.", sets: [{ amount: 9, loadKg: 60 }], offer: null, ...more });
  const stepOf = (id: string, group: MuscleGroup, sets: ReturnType<typeof set>[], advice: Advised[], more: Partial<RankInput> = {}) => calculateRanks(person(three(id, sets), { today, advice, ...more })).groups[group];

  it("repeats the workout advice word for word, and only adds which rank it leads towards", () => {
    const rank = stepOf(BENCH, "chest", [set(8, 60)], [advised(BENCH)]);
    expect(rank.nextStep).toEqual({ kind: "more", exerciseId: BENCH, name: "Barbell bench press", reason: "You did 8 on every set. Aim for 9.", towards: rank.current!.next });
    expect(nextStepText(rank)).toBe(`Barbell bench press: You did 8 on every set. Aim for 9. This leads towards ${rank.current!.next}.`);
  });

  it("agrees with the progression for hard, easy and finished sets, with the weights someone owns", () => {
    const cases: [string, MuscleGroup, number[], number, number | null, number[]][] = [
      [BENCH, "chest", [8, 7, 6], 65, 0, []], [BENCH, "chest", [9, 9, 9], 65, 2, []], ["dumbbell-curl", "biceps", [10, 10, 10], 10, 2, [5, 10, 15]],
      ["dumbbell-curl", "biceps", [12, 12, 12], 10, 2, [5, 10, 15]], ["standing-dumbbell-press", "shoulders", [12, 12, 12], 16, 2, [8, 12, 16, 24]],
    ];
    const kinds = new Set<string>();
    for (const units of ["METRIC", "IMPERIAL"] as const) for (const [id, group, amounts, kg, inReserve, owned] of cases) {
      const plan = suggest({
        exercise: exercise(id), place: "gym", target: { sets: 3, low: 8, high: 12, inReserve: 2 }, owned, units, bodyKg: 75, today, lastTrained: addDays(START, 14), trained: [0, 7, 14].map((day) => addDays(START, day)),
        history: [14, 7, 0].map((day) => ({ day: addDays(START, day), place: "gym", targetSets: 3, low: 8, high: 12, inReserve: 2, sets: amounts.map((amount) => ({ amount, loadKg: kg, inReserve })) })),
      });
      const rank = stepOf(id, group, amounts.map((amount) => set(amount, kg)), [{ exerciseId: id, kind: plan.kind, reason: plan.reason, sets: plan.sets, offer: null }]);
      expect(nextStepText(rank), id).toContain(plan.reason);
      expect(rank.nextStep.kind, `${id} ${plan.kind}`).toBe(plan.kind === "reps" || plan.kind === "load" ? "more" : "steady");
      kinds.add(rank.nextStep.kind);
    }
    expect([...kinds].sort()).toEqual(["more", "steady"]);
  });

  it("says the same calm thing when the advice is not to add anything", () => {
    for (const kind of ["less", "repeat", "return", "recovery", "check", "first"] as const) {
      const rank = stepOf(BENCH, "chest", [set(8, 60)], [advised(BENCH, { kind, reason: "Said by the plan.", sets: kind === "first" ? [] : [{ amount: 9, loadKg: 60 }] })]);
      expect(rank.nextStep, kind).toEqual({ kind: "steady", exerciseId: BENCH, name: "Barbell bench press", reason: "Said by the plan." });
      expect(nextStepText(rank)).toBe("Barbell bench press: Said by the plan.");
    }
    // Coming back or in a recovery week, another exercise doesn't ask for more either.
    const both = [0, 7, 14].map((day) => log(day, { [BENCH]: [set(8, 60)], "dumbbell-bench-press": [set(8, 25)] }));
    const mixed = (kind: Advised["kind"]) => calculateRanks(person(both, { today, advice: [advised(BENCH, { kind, reason: "First." }), advised("dumbbell-bench-press")] })).groups.chest.nextStep.kind;
    expect((["return", "recovery", "check", "repeat", "less"] as const).map(mixed)).toEqual(["steady", "steady", "steady", "more", "more"]);
  });

  it("doesn't promise a rank for an exercise far below it", () => {
    const logs = [0, 7, 14].map((day) => log(day, { [BENCH]: [set(8, 100)], "dumbbell-floor-press": [set(8, 10)] }));
    expect(calculateRanks(person(logs, { today, advice: [advised("dumbbell-floor-press")] })).groups.chest.nextStep).toMatchObject({ kind: "more", towards: null });
  });

  it("never asks someone under 18 for more weight or a loaded exercise", () => {
    const minor = { age: 15 };
    const load = stepOf(BENCH, "chest", [set(12, 40)], [advised(BENCH, { kind: "load", reason: "Add 2.5 kg.", sets: [{ amount: 9, loadKg: 42.5 }] })], minor);
    expect(load.nextStep).toEqual({ kind: "form" });
    expect(nextStepText(load)).not.toMatch(/\d|add/i);
    const back = stepOf(BENCH, "chest", [set(12, 40)], [advised(BENCH, { kind: "return", reason: "Go back up to 50 kg.", sets: [{ amount: 9, loadKg: 50 }] })], minor);
    expect(back.nextStep).toEqual({ kind: "form" });
    const reps = stepOf(BENCH, "chest", [set(12, 40)], [advised(BENCH, { reason: "You did 12. Get to 15, then move to 45 kg.", sets: [{ amount: 13, loadKg: 40 }] })], minor);
    expect(reps.nextStep.kind).toBe("more");
    expect(nextStepText(reps)).not.toMatch(/45/);
    const offer = (id: string) => [advised("push-up", { kind: "repeat", reason: "That's plenty.", sets: [{ amount: 30, loadKg: null }], offer: { exerciseId: id, name: exercise(id).name } })];
    expect(stepOf("push-up", "chest", [set(30)], offer("archer-push-up"), minor).nextStep).toMatchObject({ kind: "harder", exerciseId: "archer-push-up" });
    for (const id of ["backpack-push-up", "band-push-up", BENCH]) expect(stepOf("push-up", "chest", [set(30)], offer(id), minor).nextStep.kind, id).not.toBe("harder");
    for (const [id, group] of [["push-up", "chest"], ["pull-up", "back"], ["bodyweight-squat", "quads"], ["reverse-lunge", "quads"], ["single-leg-calf-raise", "calves"], ["table-row", "back"]] as const) {
      const step = stepOf(id, group, [set(40)], [advised(id, { sets: [{ amount: 41, loadKg: null }] })], minor).nextStep;
      if ("exerciseId" in step && step.exerciseId) expect(exercise(step.exerciseId).loadType, id).toBe("bodyweight");
    }
  });

  it("says when machines and bands can't show more, and what can", () => {
    for (const [id, group, one] of [["leg-press", "quads", set(12, 600)], ["lat-pulldown", "back", set(12, 150)], ["cable-pushdown", "triceps", set(12, 90)], ["dumbbell-lateral-raise", "shoulders", set(12, 30)]] as const) {
      const rank = stepOf(id, group, [one], [advised(id, { kind: "load", sets: [{ amount: 10, loadKg: one.loadKg! + 2.5 }] })]);
      expect(rank.current!.label, id).toBe("Gold I");
      expect(rank.nextStep, id).toMatchObject({ kind: "other", why: "machines" });
      const step = rank.nextStep as Extract<NextStep, { kind: "other" }>;
      expect(RATINGS[step.exerciseId!]!.sure).not.toBe("low");
      expect(nextStepText(rank)).toMatch(/Gold I\b.*to go further/);
    }
    const press = [set(12, 600)];
    expect(nextStepText(stepOf("leg-press", "quads", press, [advised("leg-press")], { reachable: new Set() }))).toMatch(/free weights or your own body/);
    const minor = stepOf("leg-press", "quads", press, [advised("leg-press")], { age: 15 }).nextStep as Extract<NextStep, { kind: "other" }>;
    expect(exercise(minor.exerciseId!).loadType).toBe("bodyweight");
  });

  it("never says a band or machine leads past Gold I, also before it has reached that itself", () => {
    const pull = "band-face-pull", press = "standing-dumbbell-press";
    const kgs = Array.from({ length: 120 }, (_, index) => index + 1);
    const near = kgs.find((kg) => { const level = setLevel(pull, "shoulders", { amount: 12, loadKg: kg }, false, 75, "MALE")!; return level >= 3.7 && level < 3.95; })!;
    for (const age of [30, 16]) {
      const bands = stepOf(pull, "shoulders", [set(12, near)], [advised("band-overhead-press"), advised(pull, { sets: [{ amount: 13, loadKg: near }] })], { age });
      expect(bands.current!.next).toBe("Platinum III");
      expect(bands.nextStep).toMatchObject({ kind: "other", why: "machines" });
      expect(nextStepText(bands)).not.toMatch(/Platinum/);
    }
    // With free weights in the advice too, the step is about those, whatever they say.
    const logs = [0, 7, 14].map((day) => log(day, { [pull]: [set(12, near)], [press]: [set(10, 16)] }));
    const both = (kind: Advised["kind"]) => calculateRanks(person(logs, { today, advice: [advised(pull), advised(press, { kind, sets: [{ amount: 11, loadKg: 16 }] })] })).groups.shoulders;
    expect(both("reps").current!.label).toBe("Gold I");
    expect(both("reps").nextStep).toMatchObject({ kind: "more", exerciseId: press, towards: "Platinum III" });
    expect(both("repeat").nextStep).toMatchObject({ kind: "steady", exerciseId: press });
    // Below Gold I a band still leads somewhere, and coming back still comes first.
    expect(stepOf(pull, "shoulders", [set(12, Math.round(near / 2))], [advised(pull, { sets: [{ amount: 13, loadKg: near / 2 }] })]).nextStep).toMatchObject({ kind: "more", towards: expect.any(String) });
    expect(stepOf(pull, "shoulders", [set(12, near)], [advised(pull, { kind: "return" })]).nextStep.kind).toBe("steady");
  });

  it("says when more reps add nothing", () => {
    const rank = stepOf("push-up", "chest", [set(40)], [advised("push-up", { sets: [{ amount: 41, loadKg: null }] })]);
    expect(rank.nextStep).toMatchObject({ kind: "other", why: "reps" });
    expect(nextStepText(rank)).toMatch(/^More reps of push-up don't raise this rank/);
    const offered = stepOf("push-up", "chest", [set(40)], [advised("push-up", { sets: [{ amount: 41, loadKg: null }], offer: { exerciseId: "archer-push-up", name: "Archer push-up" } })]);
    expect(nextStepText(offered)).toMatch(/archer push-up/);
  });

  it("never suggests what the person avoids or can't do", () => {
    const unsafe = new Set([BENCH, "archer-push-up"]);
    expect(stepOf(BENCH, "chest", [set(8, 60)], [advised(BENCH)], { unsafe }).nextStep).toEqual({ kind: "log" });
    expect(stepOf("push-up", "chest", [set(40)], [advised("push-up", { offer: { exerciseId: "archer-push-up", name: "Archer push-up" } })], { unsafe }).nextStep).not.toMatchObject({ exerciseId: "archer-push-up" });
  });

  it("always has something true to say, and only the top says it is the top", () => {
    const logs = steady(6);
    expect(chest(person(logs, { resting: true })).nextStep).toEqual({ kind: "rest" });
    expect(chest(person(logs)).nextStep).toEqual({ kind: "log" });
    expect(chest(person([])).nextStep).toEqual({ kind: "log" });
    const top = chest(person(weeks(3, (week) => bench(week * 7, 8, 200))));
    expect(top.current!.label).toBe("Legendary");
    expect(nextStepText(top)).toMatch(/at the top/);
    for (const rank of Object.values(calculateRanks(person(logs)).groups)) expect(nextStepText(rank)).not.toMatch(/at the top/);
  });
});
