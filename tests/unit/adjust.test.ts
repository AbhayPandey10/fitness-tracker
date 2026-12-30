import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseExercises } from "@/features/exercises/parse";
import { adjustPlan, rebuildPlan, suggestMode } from "@/features/plan/adjust";
import { generatePlan, isAllowed } from "@/features/plan/engine";
import type { PlanInput } from "@/features/plan/types";
import { addDays, weekdayOf } from "@/lib/days";

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
const days = (...weekdays: number[]) => weekdays.map((weekday) => ({ weekday, place: "home" as const }));
const before: PlanInput = {
  age: 30, experience: "some", goal: "muscle", priorityGroups: ["chest"], days: days(1, 2, 4, 5), minutes: 60,
  equipment: { home: ["band", "door_anchor", "backpack", "chair", "table", "dumbbells", "bench"], gym: [] }, bandKg: [10], limitations: [], avoid: [], startsOn: "2030-01-07",
};
const draft = generatePlan(before, library);
const plan = { ...draft, startsOn: before.startsOn, workouts: draft.workouts.map((workout, index) => ({ ...workout, key: `k${index}` })) };
/** Week 5 of 12, with one workout this week already done early. */
const today = addDays(before.startsOn, 29);
const next = plan.workouts.find((workout) => workout.day >= today)!;
let made = 0;
const change = (input: Partial<PlanInput>) => ({ plan, before, input: { ...before, ...input }, library, today, logged: new Set([next.key]), newKey: () => `new${made++}` });
const isFixed = (workout: { day: string; key: string }) => workout.day < today || workout.key === next.key;
const fixed = plan.workouts.filter(isFixed);

describe("changing answers part way through a plan", () => {
  it("knows how much each answer matters", () => {
    expect(suggestMode(before, { ...before, age: 31, bandKg: [15] })).toBe("none");
    expect(suggestMode(before, { ...before, days: [...before.days].reverse() })).toBe("none");
    for (const input of [{ minutes: 45 }, { limitations: ["knee"] }, { avoid: ["push-up"] }, { days: days(1, 3, 4, 6) }, { equipment: { home: ["band"], gym: [] } }] as Partial<PlanInput>[]) expect(suggestMode(before, { ...before, ...input })).toBe("adjust");
    for (const input of [{ goal: "strength" }, { experience: "steady" }, { priorityGroups: ["back"] }, { days: days(1, 4) }] as Partial<PlanInput>[]) expect(suggestMode(before, { ...before, ...input })).toBe("rebuild");
  });

  it.each([
    ["less equipment", { equipment: { home: ["band", "door_anchor"], gym: [] } }],
    ["a sore shoulder", { limitations: ["shoulder"] }],
    ["less time", { minutes: 20 }],
    ["other days", { days: days(1, 3, 6, 7) }],
    ["everything at once", { equipment: { home: ["band"], gym: [] }, limitations: ["knee"], minutes: 30, days: days(2, 3, 5, 6) }],
  ] as [string, Partial<PlanInput>][])("never touches past or logged workouts, and always fits: %s", (_, input) => {
    for (const result of [adjustPlan(change(input)), rebuildPlan(change(input))]) {
      expect(result.workouts.filter(isFixed)).toEqual(fixed);
      const upcoming = result.workouts.filter((workout) => !isFixed(workout));
      expect(upcoming.length).toBeGreaterThan(20);
      const now = { ...before, ...input };
      const have = new Set(now.equipment.home);
      for (const workout of upcoming) {
        expect(workout.day >= today).toBe(true);
        expect(workout.exercises.length).toBeGreaterThan(0);
        expect(workout.exercises.every((item) => isAllowed(byId.get(item.exerciseId)!, now, have))).toBe(true);
        expect(new Set(workout.exercises.map((item) => item.exerciseId)).size).toBe(workout.exercises.length);
        // Recovery and the harder third week of a phase may run a set over.
        if (input.minutes) expect(workout.minutes).toBeLessThanOrEqual(input.minutes + 7);
      }
      expect(new Set(result.workouts.map((workout) => workout.day)).size).toBe(result.workouts.length);
      expect(new Set(result.workouts.map((workout) => workout.key)).size).toBe(result.workouts.length);
      expect(result.notes.length).toBeGreaterThan(0);
    }
  });

  it("keeps everything that still fits", () => {
    const { workouts } = adjustPlan(change({ avoid: ["push-up"] }));
    workouts.forEach((workout, index) => {
      const old = plan.workouts[index]!;
      expect(workout.key).toBe(old.key);
      if (!old.exercises.some((item) => item.exerciseId === "push-up")) expect(workout).toEqual(old);
    });
  });
  it("uses the same replacement every week", () => {
    const used = plan.workouts.filter((workout) => !isFixed(workout))[0]!.exercises[0]!.exerciseId;
    const { notes } = adjustPlan(change({ avoid: [used] }));
    expect(notes.filter((note) => note.includes("becomes")).length).toBeLessThanOrEqual(2);
  });
  it("moves workouts to the new weekdays from next week on", () => {
    const { workouts } = adjustPlan(change({ days: days(1, 3, 4, 6) }));
    const later = workouts.filter((workout) => workout.week > 5);
    expect(new Set(later.map((workout) => weekdayOf(workout.day)))).toEqual(new Set([1, 3, 4, 6]));
  });
});
