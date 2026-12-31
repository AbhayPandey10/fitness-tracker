import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MUSCLE_IDS } from "@/features/exercises/catalog";
import { tierIndex } from "@/features/exercises/difficulty";
import { neighbours } from "@/features/exercises/ladder";
import { parseExercises } from "@/features/exercises/parse";
import { derive, readExerciseForm } from "@/features/exercises/schema";
import { sameExercise, searchExercises, similarExercises } from "@/features/exercises/search";
import { generatePlan } from "@/features/plan/engine";
import { insertExercise, suggestPlace } from "@/features/plan/insert";
import type { LibraryExercise, PlanInput } from "@/features/plan/types";

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));

describe("search", () => {
  it("finds exercises by any name, short form or part of a word", () => {
    expect(searchExercises("db lateral raises", library)[0]?.name).toMatch(/dumbbell lateral raise/i);
    expect(searchExercises("pull up", library)[0]?.id).toBe("pull-up");
    expect(searchExercises("pullups", library)[0]?.id).toBe("pull-up");
    expect(searchExercises("RDL", library).length).toBeGreaterThan(1);
    expect(searchExercises("lat pul", library).some((exercise) => /lat pulldown/i.test(exercise.name))).toBe(true);
    expect(searchExercises("zzz", library)).toEqual([]);
    expect(searchExercises("  ", library)).toHaveLength(library.length);
  });

  it("spots an exercise that is already there under another name", () => {
    for (const exercise of library) for (const name of [exercise.name, exercise.name.toUpperCase(), ...exercise.aliases]) expect(sameExercise(name, library), name).toBeDefined();
    expect(sameExercise("Raise, lateral (Dumbbell)", library)?.name).toMatch(/dumbbell lateral raise/i);
    expect(sameExercise("Towel lateral hold", library)).toBeUndefined();
    expect(sameExercise("!!", library)).toBeUndefined();
    expect(similarExercises("Cable lateral raise behind back", library).map((exercise) => exercise.name).join()).toMatch(/lateral raise/i);
  });
});

const form = { name: ["  Towel   lateral hold "], aliases: ["Wall raise, door raise"], primary: ["side_delts"], secondary: ["side_delts", "traps"], pattern: ["lateral_raise"], needs: ["towel"], strength: ["1"], skill: ["1"], stability: ["1"], mobility: ["0"], timed: ["yes"], low: ["20"], high: ["30"], joints: ["shoulder"], instructions: ["Push out against a wall."], mistakes: ["Shrugging\n\nHolding your breath"] };

describe("exercises people add", () => {
  it("reads the form and works out the tier with the same rubric", () => {
    const { data } = readExerciseForm(form);
    expect(data).toMatchObject({ name: "Towel lateral hold", aliases: ["Wall raise", "door raise"], secondary: ["traps"], timed: true, perSide: false, mistakes: ["Shrugging", "Holding your breath"] });
    expect(derive(data!)).toMatchObject({ loadType: "bodyweight" });
    expect(tierIndex(derive({ ...data!, strength: 4, skill: 4 }).tier)).toBeGreaterThan(tierIndex(derive(data!).tier));
  });

  it.each([
    ["name", { name: [""] }], ["primary", { primary: [] }], ["primary", { primary: ["wings"] }], ["primary", { primary: MUSCLE_IDS.slice(0, 5) }], ["pattern", { pattern: [] }], ["needs", { needs: ["spaceship"] }],
    ["low", { low: ["12"], high: ["8"] }], ["low", { low: [""] }], ["low", { high: ["2.5"] }], ["strength", { strength: ["9"] }], ["instructions", { instructions: [" "] }], ["mistakes", { mistakes: [""] }],
  ] as [string, Record<string, string[]>][])("points at the question that needs fixing: %s", (field, change) => {
    const { data, errors } = readExerciseForm({ ...form, ...change });
    expect(data).toBeNull();
    expect(errors).toHaveProperty(field);
  });

  it("offers an easier and a harder step in tier order", () => {
    const pushUp = library.find((exercise) => exercise.id === "push-up")!;
    const { easier, harder } = neighbours(pushUp, library);
    expect(easier!.score).toBeLessThan(pushUp.score);
    expect(harder!.score).toBeGreaterThan(pushUp.score);
  });
});

describe("adding to a plan", () => {
  const input: PlanInput = {
    age: 30, experience: "some", goal: "muscle", priorityGroups: [], days: [1, 2, 4, 5].map((weekday) => ({ weekday, place: "home" as const })), minutes: 45,
    equipment: { home: ["band", "door_anchor", "backpack", "chair", "table"], gym: [] }, bandKg: [], limitations: [], avoid: [], startsOn: "2030-01-07",
  };
  const workouts = generatePlan(input, library).workouts.map((workout, index) => ({ ...workout, key: `k${index}` }));
  const { data } = readExerciseForm({ ...form, needs: [] });
  const mine = { ...data!, ...derive(data!), id: "mine", staple: 1, easierId: null } as LibraryExercise;
  const situation = { workouts, library: [...library, mine], input, logged: new Set([workouts[4]!.key]) };
  const start = workouts[0]!;

  it("adds one more, and says what it does to the length and the week", () => {
    const result = insertExercise(situation, { exerciseId: "mine", key: start.key, replace: null, rest: false })!;
    expect(result.count).toBe(1);
    expect(result.minutes[1]).toBeGreaterThan(result.minutes[0]);
    expect(result.workouts[0]!.exercises).toHaveLength(start.exercises.length + 1);
    expect(result.workouts.slice(1)).toEqual(workouts.slice(1));
    const shoulders = result.sets.find((item) => item.group === "shoulders")!;
    expect(shoulders.to - shoulders.from).toBe(result.workouts[0]!.exercises.at(-1)!.sets);
  });

  it("replaces an exercise in every later workout of that kind, except logged ones", () => {
    const old = start.exercises.at(-1)!;
    const result = insertExercise(situation, { exerciseId: "mine", key: start.key, replace: old.exerciseId, rest: true })!;
    expect(result.count).toBeGreaterThan(2);
    expect(result.workouts.find((workout) => workout.key === workouts[4]!.key)).toEqual(workouts[4]);
    for (const [index, workout] of result.workouts.entries()) {
      expect(workout.exercises).toHaveLength(workouts[index]!.exercises.length);
      if (workout.title !== start.title) expect(workout).toEqual(workouts[index]);
    }
    expect(result.workouts[0]!.exercises.at(-1)).toEqual({ ...old, exerciseId: "mine", low: 20, high: 30 });
  });

  it("refuses logged workouts, sore joints, missing equipment and doubles", () => {
    const at = { exerciseId: "mine", key: start.key, replace: null, rest: true };
    expect(insertExercise(situation, { ...at, key: workouts[4]!.key })).toBeNull();
    expect(insertExercise({ ...situation, input: { ...input, limitations: ["shoulder"] } }, at)).toBeNull();
    expect(insertExercise(situation, { ...at, exerciseId: "barbell-bench-press" })).toBeNull();
    expect(insertExercise(situation, { ...at, exerciseId: start.exercises[0]!.exerciseId })).toBeNull();
    expect(insertExercise(situation, { ...at, replace: "not-there" })).toBeNull();
  });

  it("suggests a day that already trains the muscle, and makes room when time is short", () => {
    const week = workouts.slice(0, 4);
    const place = suggestPlace(situation, "mine", week, 45)!;
    expect(week.find((workout) => workout.key === place.key)!.groups).toContain("shoulders");
    expect(suggestPlace(situation, "mine", week, 90)!.replace).toBeNull();
    expect(suggestPlace(situation, "mine", week, 10)!.replace).not.toBeNull();
    expect(suggestPlace(situation, "mine", [], 45)).toBeNull();
  });
});
