import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MUSCLES } from "@/features/exercises/catalog";
import { tierIndex } from "@/features/exercises/difficulty";
import { parseExercises } from "@/features/exercises/parse";
import { isAllowed, LEVEL_CAP } from "@/features/plan/engine";
import { suggestSwaps, type SwapContext } from "@/features/plan/swaps";
import { sessionSchema } from "@/features/workout/schema";
import { addSet, editSet, finalStatus, finishSession, nextOpen, removeSet, setsDone, stepValue, suggestSet, swapExercise } from "@/features/workout/session";
import type { ExerciseCard, LoggedExercise, Session } from "@/features/workout/types";
import { toKg, toShown } from "@/lib/units";

const time = "2030-01-07T09:00:00.000Z";
const set = (amount: number, loadKg: number | null = null) => ({ amount, loadKg, inReserve: null, doneAt: time });
const item = (exerciseId: string, targetSets = 2): LoggedExercise => ({ exerciseId, name: exerciseId, loadType: "weight", timed: false, perSide: false, targetSets, low: 8, high: 12, restSec: 60, inReserve: 2, sets: [] });
const session: Session = { id: "00000000-0000-4000-8000-000000000000", plannedKey: "k", day: "2030-01-07", title: "Back", location: "home", status: "active", notes: "", startedAt: time, finishedAt: null, editedAt: time, exercises: [item("a"), item("b"), item("c", 1)] };

describe("workout in progress", () => {
  it("adds, corrects and removes sets without changing the original", () => {
    const one = addSet(session, 0, set(10, 20));
    expect(setsDone(session)).toBe(0);
    expect(editSet(one, 0, 0, { amount: 11 }).exercises[0]!.sets[0]).toMatchObject({ amount: 11, loadKg: 20 });
    expect(setsDone(removeSet(one, 0, 0))).toBe(0);
  });
  it("moves to the next exercise with sets left, going back for skipped ones", () => {
    const last = addSet(session, 2, set(10));
    expect(nextOpen(last, 0)).toBe(1);
    expect(nextOpen(last, 2)).toBe(0);
    const all = [0, 0, 1, 1].reduce((now, index) => addSet(now, index, set(10)), last);
    expect(nextOpen(all, 2)).toBeNull();
    expect(finishSession(all, time)).toMatchObject({ status: "completed", finishedAt: time });
  });
  it("does not let extra sets hide a skipped exercise", () => {
    const uneven = [0, 0, 0, 0, 1].reduce((now, index) => addSet(now, index, set(10)), session);
    expect(finalStatus(uneven)).toBe("partial");
  });
  it("keeps sets already done when swapping", () => {
    const card = { ...item("new"), tier: "iron", primary: [], secondary: [], instructions: "", mistakes: [], media: [], owned: [], last: null } as ExerciseCard;
    expect(swapExercise(session, 0, card).exercises.map((exercise) => exercise.exerciseId)).toEqual(["new", "b", "c"]);
    const partly = swapExercise(addSet(session, 0, set(10)), 0, card);
    expect(partly.exercises.map(({ exerciseId, targetSets }) => [exerciseId, targetSets])).toEqual([["a", 1], ["new", 1], ["b", 2], ["c", 1]]);
  });
  it("starts from last time, then from this workout", () => {
    const last = { day: "2030-01-01", sets: [{ amount: 9, loadKg: 22 }] };
    expect(suggestSet(item("a"), { last, owned: [] })).toEqual({ amount: 9, loadKg: 22 });
    expect(suggestSet({ ...item("a"), sets: [set(12, 24)] }, { last, owned: [] })).toEqual({ amount: 12, loadKg: 24 });
    expect(suggestSet({ ...item("a"), loadType: "band" }, { last: null, owned: [25] })).toEqual({ amount: 8, loadKg: 25 });
  });
  it("steps evenly, through owned weights, and never below zero", () => {
    expect(stepValue(20, 1, 2.5)).toBe(22.5);
    expect(stepValue(21, 1, 2.5)).toBe(22.5);
    expect(stepValue(21, -1, 2.5)).toBe(20);
    expect(stepValue(0, -1, 1)).toBe(0);
    expect(stepValue(null, 1, 2.5)).toBe(2.5);
    expect([stepValue(5, 1, 1, [15, 5]), stepValue(15, 1, 1, [15, 5]), stepValue(null, 1, 1, [15, 5])]).toEqual([15, 15, 5]);
  });
  it("shows pounds without drifting", () => {
    for (let lb = 0; lb <= 400; lb += 2.5) expect(toShown(toKg(lb, "IMPERIAL"), "IMPERIAL")).toBe(lb);
  });
  it("refuses impossible numbers from a phone", () => {
    expect(sessionSchema.safeParse(session).success).toBe(true);
    for (const bad of [set(-1), set(1.5), set(10, -5), set(10, 5000)]) expect(sessionSchema.safeParse(addSet(session, 0, bad)).success).toBe(false);
    expect(sessionSchema.safeParse({ ...session, id: "../other" }).success).toBe(false);
  });
});

describe("swaps", () => {
  const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
  const home = new Set(["band", "door_anchor", "backpack", "chair", "table"]);
  const context: SwapContext = { experience: "new", limitations: [], avoid: [], have: home, exclude: new Set() };
  const usable = library.filter((exercise) => isAllowed(exercise, context, home));

  it("only offers allowed exercises for the same muscles, at a sensible level", () => {
    for (const current of usable) {
      for (const { exercise, reason } of suggestSwaps(current, library, context)) {
        expect(isAllowed(exercise, context, home)).toBe(true);
        expect(exercise.id).not.toBe(current.id);
        expect(tierIndex(exercise.tier)).toBeLessThanOrEqual(Math.max(LEVEL_CAP.new, tierIndex(current.tier)));
        const groups = current.primary.map((muscle) => MUSCLES[muscle].group);
        expect(exercise.primary.some((muscle) => groups.includes(MUSCLES[muscle].group))).toBe(true);
        expect(reason).not.toBe("");
      }
    }
  });
  it("finds something for almost everything a home user can do", () => {
    const without = usable.filter((exercise) => !suggestSwaps(exercise, library, context).length).map((exercise) => exercise.id);
    expect(without.length / usable.length, without.join(", ")).toBeLessThan(0.08);
  });
  it("respects injuries, avoided exercises and ones already in the workout", () => {
    const push = library.find((exercise) => exercise.id === "push-up")!;
    const first = suggestSwaps(push, library, context)[0]!.exercise.id;
    for (const change of [{ avoid: [first] }, { exclude: new Set([first]) }]) expect(suggestSwaps(push, library, { ...context, ...change }).map(({ exercise }) => exercise.id)).not.toContain(first);
    expect(suggestSwaps(push, library, { ...context, limitations: ["wrist"] }).every(({ exercise }) => !exercise.joints.includes("wrist"))).toBe(true);
  });
});
