import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, EQUIPMENT_IDS, JOINT_IDS, MUSCLE_GROUPS, type MuscleGroup } from "@/features/exercises/catalog";
import { tierIndex } from "@/features/exercises/difficulty";
import { parseExercises } from "@/features/exercises/parse";
import { generatePlan, isAllowed } from "@/features/plan/engine";
import { EXPERIENCE, GOALS, MINUTES, type Experience, type Goal } from "@/features/plan/options";
import type { PlanInput } from "@/features/plan/types";
import { weekdayOf } from "@/lib/days";

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
const at = (place: "home" | "gym") => EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes(place));
const days = (place: "home" | "gym", ...weekdays: number[]) => weekdays.map((weekday) => ({ weekday, place }));

/** The example person from the brief: slim, wants a V-shape, trains at home with one 25 kg band. */
const example: PlanInput = {
  age: 19, experience: "new", goal: "v_taper", priorityGroups: ["shoulders", "back"], days: days("home", 1, 2, 4, 5), minutes: 45,
  equipment: { home: ["band", "door_anchor", "backpack", "chair", "table", "step", "towel"], gym: [] }, bandKg: [25], limitations: [], avoid: [], startsOn: "2026-12-30",
};
const plan = (change: Partial<PlanInput> = {}) => generatePlan({ ...example, ...change }, library);
const ids = (draft: ReturnType<typeof plan>) => new Set(draft.workouts.flatMap((workout) => workout.exercises.map((item) => item.exerciseId)));

describe("plan generation", () => {
  it("gives the same plan for the same answers", () => expect(plan()).toEqual(plan()));

  it("trains on the chosen weekdays for 12 weeks, starting today", () => {
    const { workouts } = plan();
    expect(workouts).toHaveLength(48);
    expect(workouts[0]!.day).toBe("2026-12-31");
    expect(new Set(workouts.map((workout) => weekdayOf(workout.day)))).toEqual(new Set([1, 2, 4, 5]));
    expect(workouts.at(-1)!.week).toBe(12);
  });

  it("starts manageable, gets harder, and has easier recovery weeks", () => {
    const { workouts } = plan();
    const sets = (week: number) => workouts.filter((workout) => workout.week === week).flatMap((workout) => workout.exercises).reduce((sum, item) => sum + item.sets, 0);
    expect(sets(1)).toBeLessThan(sets(5));
    // Time is fixed, so the last phase gets harder through effort and harder versions more than extra sets.
    expect(sets(5)).toBeLessThanOrEqual(sets(9));
    for (const week of [4, 8]) {
      expect(sets(week)).toBeLessThan(sets(week - 1) * 0.7);
      expect(workouts.filter((workout) => workout.week === week).every((workout) => workout.recovery)).toBe(true);
    }
    const effort = (week: number) => Math.min(...workouts.filter((workout) => workout.week === week).flatMap((workout) => workout.exercises.map((item) => item.inReserve)));
    expect(effort(1)).toBeGreaterThan(effort(5));
    expect(effort(5)).toBeGreaterThan(effort(9));
  });

  it("gives priority muscles the most work, without neglecting the rest", () => {
    for (const { weeklySets } of plan().phases) {
      const others = MUSCLE_GROUPS.filter((group) => !example.priorityGroups.includes(group)).map((group) => weeklySets[group] ?? 0);
      for (const group of example.priorityGroups) expect(weeklySets[group]).toBeGreaterThan(Math.max(...others));
      for (const group of ["chest", "quads", "hamstrings", "glutes", "biceps", "triceps", "core"] as const) expect(weeklySets[group], group).toBeGreaterThanOrEqual(4);
    }
  });

  it("warns that a 25 kg band is heavy for side raises", () => {
    expect(plan().summary.notes.join(" ")).toContain("25 kg band is heavy");
    expect(plan({ bandKg: [5, 25] }).summary.notes.join(" ")).not.toContain("band is heavy");
  });

  it("uses the whole library: new equipment changes the exercises", () => {
    const bar = ids(plan({ equipment: { home: [...example.equipment.home, "pullup_bar", "dumbbells", "bench"], gym: [] } }));
    expect([...bar].some((id) => byId.get(id)!.needs.some((need) => need.includes("pullup_bar")))).toBe(true);
    expect([...bar].some((id) => byId.get(id)!.needs.includes("dumbbells"))).toBe(true);
    const gym = ids(plan({ days: days("gym", 1, 2, 4, 5), equipment: { home: [], gym: at("gym") }, experience: "steady" }));
    expect([...gym].filter((id) => byId.get(id)!.loadType === "weight").length).toBeGreaterThan(gym.size / 2);
  });

  it("uses each place's own equipment when training at both", () => {
    const { workouts } = plan({ days: [...days("home", 1, 4), ...days("gym", 2, 5)], equipment: { home: ["band"], gym: at("gym") } });
    for (const workout of workouts.filter((item) => item.place === "home")) for (const { exerciseId } of workout.exercises) expect(["bodyweight", "band"]).toContain(byId.get(exerciseId)!.loadType);
  });

  it("says so when nothing suits a muscle, instead of padding", () => {
    const draft = plan({ equipment: { home: [], gym: [] }, limitations: ["knee"] });
    expect(draft.summary.notes.join(" ")).toMatch(/quads/);
    expect(ids(draft)).not.toContain("side-lying-adduction");
  });

  it("holds back for older and younger people", () => {
    for (const age of [16, 65]) for (const workout of plan({ age, experience: "steady" }).workouts) for (const item of workout.exercises) expect(item.inReserve).toBeGreaterThanOrEqual(2);
  });

  it("needs at least one training day", () => expect(() => plan({ days: [] })).toThrow());
});

describe("rules that hold for everyone", () => {
  // Walks through very different people in a fixed order, so a failure can be repeated.
  const people: PlanInput[] = [];
  const homes = [[], ["band"], ["dumbbells"], ["pullup_bar", "chair"], at("home")];
  const weeks = [[3], [1, 4], [1, 3, 5], [1, 2, 3, 4], [1, 2, 4, 5, 6], [1, 2, 3, 4, 5, 6], [1, 2, 3, 4, 5, 6, 7]];
  let turn = 0;
  for (const experience of Object.keys(EXPERIENCE) as Experience[])
    for (const goal of Object.keys(GOALS) as Goal[])
      for (const week of weeks) {
        turn++;
        const place = turn % 3 === 0 ? "gym" : "home";
        people.push({
          ...example, experience, goal, days: days(place, ...week), minutes: MINUTES[turn % MINUTES.length]!, age: [17, 25, 40, 68][turn % 4]!,
          equipment: { home: homes[turn % homes.length]!, gym: at("gym") },
          priorityGroups: turn % 2 ? [MUSCLE_GROUPS[turn % MUSCLE_GROUPS.length] as MuscleGroup] : [],
          limitations: turn % 4 === 0 ? [JOINT_IDS[turn % JOINT_IDS.length]!] : [], avoid: turn % 5 === 0 ? ["push-up", "plank"] : [],
        });
      }

  it(`stays safe and within time for ${people.length} different people`, () => {
    const problems: string[] = [];
    for (const input of people) {
      const who = `${input.experience} ${input.goal} ${input.days.length}d ${input.minutes}m age ${input.age} [${input.equipment.home}] ${input.days[0]!.place} limits ${input.limitations}`;
      const draft = generatePlan(input, library);
      const cap = { new: 3, some: 4, steady: 5, advanced: 6 }[input.experience];
      for (const workout of draft.workouts) {
        const have = new Set(input.equipment[workout.place]);
        const used = workout.exercises.map((item) => item.exerciseId);
        if (workout.exercises.length < 2) problems.push(`${who}: ${workout.day} has ${workout.exercises.length} exercises`);
        if (new Set(used).size !== used.length) problems.push(`${who}: repeats an exercise on ${workout.day}`);
        if (workout.minutes > input.minutes * 1.2 + 5) problems.push(`${who}: ${workout.minutes} minutes`);
        for (const item of workout.exercises) {
          const exercise = byId.get(item.exerciseId)!;
          if (!isAllowed(exercise, input, have)) problems.push(`${who}: not allowed ${exercise.id}`);
          if (tierIndex(exercise.tier) > cap) problems.push(`${who}: too hard ${exercise.id}`);
          if (item.sets < 1 || item.sets > 5 || item.inReserve < 1 || item.low < 3) problems.push(`${who}: ${JSON.stringify(item)}`);
        }
      }
      for (const { weeklySets } of draft.phases) for (const [group, sets] of Object.entries(weeklySets)) if (sets > 40) problems.push(`${who}: ${sets} sets for ${group}`);
    }
    expect([...new Set(problems)].slice(0, 15)).toEqual([]);
  });
});
