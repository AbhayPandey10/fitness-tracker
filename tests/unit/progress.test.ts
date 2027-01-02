import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { EQUIPMENT, EQUIPMENT_IDS } from "@/features/exercises/catalog";
import { parseExercises } from "@/features/exercises/parse";
import type { LibraryExercise, PlanInput } from "@/features/plan/types";
import { entriesBetween, monthRange, type LoggedDay, type PlannedDay } from "@/features/progress/calendar";
import { findOffer, offerKey } from "@/features/progress/offers";
import { bestsOf, newRecords, oneRepMax } from "@/features/progress/records";
import { streakOf } from "@/features/progress/streak";
import { bodyOf } from "@/features/progress/trend";
import type { Best, Suggestion } from "@/features/progress/types";
import { checkSet, usualOf, usualWith, type SetFacts } from "@/features/progress/typos";
import { setsByWeek } from "@/features/progress/volume";
import { editSet, mergeSessions, stampAfter, suggestionFor, suggestSet, swapExercise } from "@/features/workout/session";
import type { ExerciseCard, LoggedExercise, Session } from "@/features/workout/types";
import { addDays } from "@/lib/days";
import { fromThisSite } from "@/lib/same-origin";

const set = (amount: number, loadKg: number | null = null) => ({ amount, loadKg });
const many = (count: number, amount: number, loadKg: number | null = null) => Array.from({ length: count }, () => set(amount, loadKg));

describe("numbers that look mistyped", () => {
  const facts = (change: Partial<SetFacts> = {}): SetFacts => ({ loadType: "weight", name: "Barbell bench press", timed: false, high: 12, pattern: "horizontal_push", usual: usualOf(many(9, 8, 80)), bodyKg: 75, ...change });
  it("asks about 800 kg instead of 80 and guesses what was meant", () => {
    expect(checkSet(set(8, 800), facts())).toEqual({ field: "load", value: 800, guess: 80, because: "history", against: 80 });
    expect(checkSet(set(8, 800), facts({ usual: null }))).toMatchObject({ field: "load", guess: 80, because: "body" });
    expect(checkSet(set(8, 8), facts())).toMatchObject({ field: "load", guess: 80 });
    expect(checkSet(set(120, 80), facts())).toMatchObject({ field: "amount", guess: 12 });
  });
  it("leaves real training alone", () => {
    for (const kg of [20, 40, 60, 77.5, 82.5, 90, 100, 120]) expect(checkSet(set(8, kg), facts()), `${kg}`).toBeNull();
    expect(checkSet(set(25, 80), facts())).toBeNull();
    // A first ever warm-up followed by the real weight.
    expect(checkSet(set(8, 60), facts({ usual: usualOf([set(12, 20)]) }))).toBeNull();
    expect(checkSet(set(10, 300), facts({ name: "Leg press", pattern: "squat", usual: null }))).toBeNull();
    expect(checkSet(set(12, 12), facts({ usual: usualOf(many(6, 12, 5)) }))).toBeNull();
  });
  it("doesn't ask again about something that was right before", () => {
    expect(checkSet(set(5, 260), facts({ usual: null }))).not.toBeNull();
    expect(checkSet(set(5, 260), facts({ usual: usualOf([{ ...set(5, 260), doubt: "load", confirmed: true }]) }))).toBeNull();
    expect(checkSet(set(5, 260), facts({ usual: usualOf([{ ...set(5, 260), doubt: "load" }]) }))).not.toBeNull();
  });
  it("knows help can't be more than the body, and a hold that ran on", () => {
    expect(checkSet(set(8, 300), facts({ loadType: "assist", name: "Machine-assisted pull-up", usual: null }))).toMatchObject({ field: "load", guess: 30 });
    expect(checkSet(set(1900), facts({ loadType: "bodyweight", name: "Plank", timed: true, high: 60, usual: usualOf(many(4, 45)) }))).toMatchObject({ field: "amount", guess: null });
    // 0 is a real load where the bar or the body isn't typed, so the first plates after it are no slip. Real slips still are.
    for (const unlogged of [{ bar: 10 }, { body: 1 }]) {
      const from = (kg: number, sets: number) => facts({ name: "T-bar row", pattern: "horizontal_pull", usual: usualOf(many(sets, 12, kg)), unlogged });
      for (const sets of [1, 9]) for (const kg of [1, 5, 10, 20]) expect(checkSet(set(8, kg), from(0, sets)), `${kg} after ${sets} sets`).toBeNull();
      expect(checkSet(set(8, 100), from(0, 9))).toMatchObject({ field: "load" });
      expect(checkSet(set(8, 100), from(10, 9))).toMatchObject({ field: "load", guess: 10 });
      expect(checkSet(set(8, 25), from(2.5, 9))).toMatchObject({ field: "load", guess: 2.5 });
    }
    expect(checkSet(set(150), facts({ loadType: "bodyweight", name: "Plank", timed: true, high: 60, usual: null }))).toBeNull();
  });
  it("adds today's sets to what is usual", () => {
    expect(usualWith(null, [])).toBeNull();
    expect(usualWith(usualOf(many(3, 8, 80)), [set(10, 90)])).toEqual({ sets: 4, loadKg: 80, leastLoadKg: 80, mostLoadKg: 90, mostAmount: 10 });
  });
});

describe("personal records", () => {
  const bench = { exerciseId: "bench", name: "Bench press", loadType: "weight" as const, timed: false, perSide: false };
  const records = (now: ReturnType<typeof set>[], before: Best[], exercise: Partial<Omit<typeof bench, "loadType">> & { loadType?: "weight" | "bodyweight" | "band" | "assist" } = {}) => newRecords([{ ...bench, ...exercise, sets: now }], new Map([["bench", before]]));
  const old = bestsOf([set(10, 60), set(8, 70), set(20, 40)]);
  it("finds the heaviest weight, the best estimate and more reps", () => {
    expect(records([set(6, 75)], old).map(({ kind, value, before }) => [kind, value, before])).toEqual([["weight", 75, 70], ["oneRepMax", 90, 88.7]]);
    expect(records([set(9, 70)], old).map(({ kind, value, before }) => [kind, value, before])).toEqual([["oneRepMax", 91, 88.7], ["reps", 9, 8]]);
    expect(records([set(8, 70), set(10, 60)], old)).toEqual([]);
  });
  it("only estimates from sets of 1 to 12", () => {
    expect(oneRepMax(100, 1)).toBe(100);
    expect(records([set(25, 60)], old).map((record) => record.kind)).toEqual(["reps"]);
    expect(records([set(25, 65)], old)).toEqual([]);
  });
  it("has nothing to celebrate the first time, and ignores numbers in doubt", () => {
    expect(records([set(6, 75)], [])).toEqual([]);
    expect(records([{ ...set(6, 700), doubt: "load" } as ReturnType<typeof set>], old)).toEqual([]);
  });
  it("counts less help, more reps and longer holds", () => {
    expect(records([set(8, 15)], bestsOf([set(8, 20)]), { loadType: "assist" })).toMatchObject([{ kind: "weight", value: 15, before: 20, help: true }]);
    expect(records([set(8, 25)], bestsOf([set(8, 20)]), { loadType: "assist" })).toEqual([]);
    expect(records([set(21)], bestsOf([set(20)]), { loadType: "bodyweight" })).toMatchObject([{ kind: "reps", value: 21, before: 20 }]);
    expect(records([set(65)], bestsOf([set(60)]), { loadType: "bodyweight", timed: true })).toMatchObject([{ kind: "hold", value: 65 }]);
  });
});

describe("weeks in a row", () => {
  // Three planned days a week, from a Monday.
  const MONDAY = "2030-01-07";
  const plan = (weeks: number, recovery: number[] = []) => Array.from({ length: weeks }, (_, week) => [0, 2, 4].map((offset) => ({ key: `${week}-${offset}`, day: addDays(MONDAY, week * 7 + offset), recovery: recovery.includes(week) }))).flat();
  const log = (key: string, status: LoggedDay["status"] = "completed", day = plan(9).find((item) => item.key === key)!.day): LoggedDay => ({ id: key, key, day, title: "", status });
  const all = (weeks: number, skip: string[] = []) => plan(weeks).filter(({ key }) => !skip.includes(key)).map(({ key }) => log(key));
  const sunday = (week: number) => addDays(MONDAY, week * 7 + 6);
  it("counts weeks with every workout done, cut short, late or skipped", () => {
    expect(streakOf(plan(3), all(3), sunday(2))).toEqual({ current: 3, best: 3, thisWeek: true });
    const mixed = [...all(3, ["0-2", "1-0", "2-4"]), log("0-2", "partial"), log("1-0", "completed", addDays(MONDAY, 13)), log("2-4", "skipped")];
    expect(streakOf(plan(3), mixed, sunday(2)).current).toBe(3);
  });
  it("starts again only after a workout nothing was said about", () => {
    expect(streakOf(plan(4), all(4, ["1-2"]), sunday(3))).toEqual({ current: 2, best: 2, thisWeek: true });
  });
  it("leaves days to catch up", () => {
    expect(streakOf(plan(3), all(3, ["2-4"]), sunday(2))).toMatchObject({ current: 2, thisWeek: false });
    expect(streakOf(plan(2), all(2, ["1-4"]), addDays(sunday(1), 1)).current).toBe(1);
    expect(streakOf(plan(2), all(2, ["1-4"]), addDays(sunday(1), 4)).current).toBe(0);
  });
  it("never punishes rest days, recovery weeks, being ill or a week without a plan", () => {
    expect(streakOf(plan(4, [1]), all(4, ["1-0", "1-2", "1-4"]), sunday(3)).current).toBe(3);
    const ill = [...all(3, ["1-0", "1-2", "1-4"]), log("1-0", "skipped"), log("1-2", "skipped"), log("1-4", "skipped")];
    expect(streakOf(plan(3), ill, sunday(2)).current).toBe(2);
    expect(streakOf([...plan(1), ...plan(3).slice(6)], all(3, ["1-0", "1-2", "1-4"]), sunday(2)).current).toBe(2);
  });
  it("does not count the running week before it is done, and is zero for someone new", () => {
    expect(streakOf(plan(3), all(2), addDays(MONDAY, 15))).toMatchObject({ current: 2, thisWeek: false });
    expect(streakOf([], [], MONDAY)).toEqual({ current: 0, best: 0, thisWeek: false });
  });
  it("is neutral about days off for being ill, hurt or away", () => {
    const off = (from: number, to: number) => [{ from: addDays(MONDAY, from), to: addDays(MONDAY, to) }];
    const away = ["1-0", "1-2", "1-4"];
    expect(streakOf(plan(3), all(3, away), sunday(2)).current).toBe(1);
    expect(streakOf(plan(3), all(3, away), sunday(2), off(7, 13)).current).toBe(2);
    // What was done anyway still counts.
    expect(streakOf(plan(3), all(3), sunday(2), off(7, 13)).current).toBe(3);
    // A pause that starts midweek doesn't cover the workout missed before it.
    expect(streakOf(plan(3), all(3, away), sunday(2), off(8, 13)).current).toBe(1);
    // Neither open nor still waiting.
    expect(streakOf(plan(2), all(2, ["1-4"]), sunday(1), off(11, 13))).toMatchObject({ current: 2, thisWeek: true });
  });
  it("doesn't count weeks off in full as weeks without a plan", () => {
    const off = [{ from: addDays(MONDAY, 21), to: addDays(MONDAY, 21 + 69) }];
    expect(streakOf(plan(3), all(3), sunday(13)).current).toBe(0);
    expect(streakOf(plan(3), all(3), sunday(13), off).current).toBe(3);
    expect(streakOf(plan(3), all(3), sunday(16), off).current).toBe(0);
    const back = [...all(3), log("later", "completed", addDays(MONDAY, 13 * 7))];
    expect(streakOf(plan(3), back, sunday(13), off).current).toBe(4);
    expect(streakOf(plan(3), back, sunday(13)).current).toBe(1);
  });
  it("ends after three empty weeks without a plan, and keeps the best", () => {
    const after = (weeks: number) => streakOf(plan(3), all(3), sunday(2 + weeks));
    expect([0, 2, 3, 4, 40].map((weeks) => after(weeks).current)).toEqual([3, 3, 3, 0, 0]);
    expect(after(40).best).toBe(3);
  });
  it("keeps counting workouts from an earlier plan", () => {
    const earlier = [0, 7].map((offset) => ({ ...log("0-0"), key: `old${offset}`, day: addDays(MONDAY, offset - 14) }));
    expect(streakOf(plan(1), [...earlier, ...all(1)], sunday(0)).current).toBe(3);
  });
});

describe("the calendar", () => {
  const planned: PlannedDay[] = [["a", "2030-01-07"], ["b", "2030-01-09"], ["c", "2030-01-11"], ["d", "2030-01-30"]].map(([key, day]) => ({ key: key!, day: day!, title: key!, recovery: false }));
  const log = (id: string, key: string | null, day: string, status: LoggedDay["status"] = "completed"): LoggedDay => ({ id, key, day, title: id, status });
  it("shows a workout on the day it was done and says where it came from", () => {
    const entries = entriesBetween(planned, [log("1", "a", "2030-01-08"), log("2", null, "2030-01-10"), log("3", "b", "2030-01-15", "skipped")], "2030-01-01", "2030-01-31", "2030-01-20");
    expect(entries.map(({ state, day, plannedFor, logId, key }) => [state, day, plannedFor, logId, key])).toEqual([
      ["done", "2030-01-08", "2030-01-07", "1", "a"], ["skipped", "2030-01-09", null, "3", "b"], ["done", "2030-01-10", null, "2", null], ["open", "2030-01-11", null, null, "c"], ["planned", "2030-01-30", null, null, "d"],
    ]);
  });
  it("knows how long months are", () => expect(["2030-02", "2028-02", "2030-12"].map((month) => monthRange(month)[1])).toEqual(["2030-02-28", "2028-02-29", "2030-12-31"]));
});

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8"))) as unknown as LibraryExercise[];
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));

it("compares sets done with sets planned, week by week", () => {
  const push = (day: string, sets: number) => ({ day, exercises: [{ exerciseId: "push-up", sets }] });
  const weeks = setsByWeek([push("2030-01-08", 3), push("2030-01-15", 4)], [push("2030-01-08", 2)], byId, "2030-01-16", 2);
  expect(weeks.map(({ start, done, planned }) => [start, done, planned])).toEqual([["2030-01-07", 2, 3], ["2030-01-14", 0, 4]]);
  expect(weeks[0]!.groups).toContainEqual({ group: "chest", done: 2, planned: 3 });
  expect(weeks[0]!.groups).toContainEqual({ group: "core", done: 1, planned: 1.5 });
});

describe("body weight", () => {
  const entry = (offset: number, weightKg: number | null) => ({ id: `${offset}`, day: addDays("2030-01-01", offset), weightKg, waistCm: null, bodyFatPct: null });
  it("draws a calm line and leaves a slip out of it", () => {
    const body = bodyOf([70, 71, 69.5, 700, 70.5, 69, 70].map((kg, index) => entry(index * 3, kg)), "2030-01-20");
    expect(body.entries.filter((item) => item.odd).map((item) => item.weightKg)).toEqual([700]);
    expect(body.trend).toHaveLength(6);
    for (const { kg } of body.trend) expect(Math.abs(kg - 70)).toBeLessThan(0.8);
  });
  it("follows a real change, however large", () => {
    const body = bodyOf(Array.from({ length: 60 }, (_, index) => entry(index * 7, 100 - index * 0.5)), addDays("2030-01-01", 59 * 7));
    expect(body.entries.some((item) => item.odd)).toBe(false);
    expect(body.trend.at(-1)!.kg).toBeCloseTo(71, 0);
    expect(body.perWeekKg).toBeCloseTo(-0.5, 1);
  });
  it("says nothing about a trend from too few weigh-ins", () => expect(bodyOf([entry(0, 70), entry(1, null), entry(9, 69)], "2030-01-11")).toMatchObject({ perWeekKg: null, trend: [{ kg: 70 }, {}] }));
});

describe("offering another version", () => {
  const all = EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes("home"));
  const input: PlanInput = { age: 30, experience: "some", goal: "muscle", priorityGroups: [], days: [{ weekday: 1, place: "home" }], minutes: 45, equipment: { home: [], gym: [] }, bandKg: [], limitations: [], avoid: [], startsOn: "2030-01-01" };
  const offer = (direction: "harder" | "easier", id: string, change: Partial<PlanInput> = {}, declined: string[] = [], exclude: string[] = []) => findOffer(direction, byId.get(id)!, library, { input: { ...input, ...change }, place: "home", exclude: new Set([id, ...exclude]), declined: new Set(declined) });
  it("follows the saved ladder within what the person has", () => {
    expect(offer("easier", "push-up")?.to).toBe("knee-push-up");
    const harder = offer("harder", "push-up", { equipment: { home: all, gym: [] } })!;
    expect(byId.get(harder.to)!.easierId).toBe("push-up");
    const bare = offer("harder", "push-up");
    if (bare) expect(byId.get(bare.to)!.needs).toEqual([]);
  });
  it("respects injuries, no thanks, the level, and what is already in the workout", () => {
    const equipment = { home: all, gym: [] };
    const first = offer("harder", "push-up", { equipment })!;
    expect(offer("harder", "push-up", { equipment }, [offerKey("push-up", first.to)])?.to).not.toBe(first.to);
    expect(offer("harder", "push-up", { equipment }, [], [first.to])?.to).not.toBe(first.to);
    expect(offer("harder", "push-up", { equipment, limitations: ["wrist", "shoulder"] })).toBeNull();
    for (const exercise of library) {
      const found = offer("harder", exercise.id, { equipment, experience: "new" });
      if (found) expect(byId.get(found.to)!.score, `${exercise.id} to ${found.to}`).toBeGreaterThanOrEqual(exercise.score);
    }
  });
});

describe("two copies of one workout", () => {
  const time = (minute: number) => `2030-01-07T09:${String(minute).padStart(2, "0")}:00.000Z`;
  const done = (minute: number, amount: number) => ({ amount, loadKg: 20, inReserve: null, doneAt: time(minute) });
  const item = (exerciseId: string, sets: ReturnType<typeof done>[]) => ({ exerciseId, name: exerciseId, loadType: "weight", timed: false, perSide: false, targetSets: 2, low: 8, high: 12, restSec: 60, inReserve: 2, sets }) as LoggedExercise;
  const copy = (exercises: LoggedExercise[], change: Partial<Session> = {}) => ({ id: "x", plannedKey: null, day: "2030-01-07", title: "t", location: "home", status: "active", notes: "", startedAt: time(0), finishedAt: null, editedAt: time(30), exercises, ...change }) as Session;
  it("keeps every set of both, and the newer numbers", () => {
    const theirs = copy([item("a", [done(1, 10)]), item("b", [])]);
    const mine = copy([item("a", [done(1, 99), done(2, 9)]), item("c", [done(3, 8)])], { status: "completed", finishedAt: time(9), notes: "mine", editedAt: time(20) });
    const both = mergeSessions(theirs, mine);
    expect(both.exercises.map(({ exerciseId, sets }) => [exerciseId, sets.map((set) => set.amount)])).toEqual([["a", [10, 9]], ["b", []], ["c", [8]]]);
    expect(both).toMatchObject({ status: "partial", finishedAt: time(9), notes: "mine" });
    expect(both.editedAt > theirs.editedAt).toBe(true);
  });
  it("is always stamped later than the copy it changes, whatever the phone's clock says", () => {
    expect(stampAfter("2999-01-01T00:00:00.000Z")).toBe("2999-01-01T00:00:00.001Z");
    expect(Date.parse(stampAfter(time(0)))).toBeGreaterThan(Date.now() - 5000);
  });
  it("keeps a set once, also when an exercise is in the workout twice", () => {
    const newer = copy([item("a", [done(1, 10)]), item("b", [done(2, 10)]), item("a", [done(3, 10)])]);
    const both = mergeSessions(newer, copy([item("b", [done(2, 10)]), item("a", [done(3, 10), done(4, 9)]), item("a", [done(1, 10)])]));
    expect(both.exercises.flatMap(({ sets }) => sets.map((set) => set.doneAt)).sort()).toEqual([1, 2, 3, 4].map(time));
  });
  it("starts the drums at the easiest weight when everything is too heavy", () => {
    const next: Suggestion = { kind: "first", sets: [], reason: "Too heavy" };
    const last = { day: "2030-01-01", sets: [{ amount: 10, loadKg: 4 }] };
    expect(suggestSet(item("a", []), { owned: [16, 24], next, last })).toEqual({ amount: 1, loadKg: 16 });
    expect(suggestSet({ ...item("a", []), loadType: "assist" }, { owned: [5, 10], next, last })).toEqual({ amount: 1, loadKg: 10 });
  });
  it("remembers how many sets were planned when an exercise is swapped halfway", () => {
    const card = { ...item("new", []), tier: "iron", primary: [], secondary: [], instructions: "", mistakes: [], media: [], owned: [], last: null } as unknown as ExerciseCard;
    const swapped = swapExercise(copy([{ ...item("a", [done(1, 12), done(2, 12)]), targetSets: 4 }]), 0, card);
    expect(swapped.exercises.map(({ targetSets, plannedSets }) => [targetSets, plannedSets])).toEqual([[2, 4], [2, 4]]);
    expect(swapExercise(copy([item("a", [])]), 0, card).exercises[0]!.plannedSets).toBeUndefined();
  });
});

describe("starting from the suggestion", () => {
  const next: Suggestion = { kind: "reps", reason: "", sets: [set(10, 20), set(9, 20)] };
  const item: LoggedExercise = { exerciseId: "a", name: "a", loadType: "weight", timed: false, perSide: false, targetSets: 2, low: 8, high: 12, restSec: 60, inReserve: 2, sets: [] };
  const logged = (amount: number, loadKg: number | null) => ({ amount, loadKg, inReserve: null, doneAt: "2030-01-07T09:00:00.000Z" });
  const card = { last: { day: "2030-01-01", sets: [set(8, 20)] }, owned: [], next, later: [{ from: "2030-02-01", next: { ...next, sets: [set(8, 15)] } }] };
  it("fills in each set, and follows the person when they do something else", () => {
    expect(suggestSet(item, card)).toEqual(set(10, 20));
    expect(suggestSet({ ...item, sets: [logged(10, 20)] }, card)).toEqual(set(9, 20));
    expect(suggestSet({ ...item, sets: [logged(7, 20)] }, card)).toEqual(set(7, 20));
    expect(suggestSet({ ...item, sets: [logged(12, 25)] }, card)).toEqual(set(12, 25));
  });
  it("is lighter when the phone was offline through a long break", () => {
    expect(suggestionFor(card, "2030-01-20")).toBe(next);
    expect(suggestSet(item, card, "2030-02-03")).toEqual(set(8, 15));
  });
  it("forgets a confirmed number once it is changed", () => {
    const session = { exercises: [{ ...item, sets: [{ ...logged(8, 200), confirmed: true }] }] } as unknown as Session;
    expect(editSet(session, 0, 0, { inReserve: 2 }).exercises[0]!.sets[0]!.confirmed).toBe(true);
    expect(editSet(session, 0, 0, { loadKg: 20 }).exercises[0]!.sets[0]!.confirmed).toBeUndefined();
    expect(editSet(session, 0, 0, { confirmed: true, loadKg: 20 }).exercises[0]!.sets[0]!.confirmed).toBe(true);
  });
});

it("refuses changes sent by another website", () => {
  const from = (headers: Record<string, string>) => fromThisSite(new Request("http://localhost/api/photos", { method: "POST", headers: { host: "localhost", ...headers } }));
  expect([from({ "sec-fetch-site": "same-origin" }), from({ "sec-fetch-site": "cross-site" }), from({ "sec-fetch-site": "same-site" }), from({ origin: "http://localhost" }), from({ origin: "https://example.com" }), from({ origin: "null" })]).toEqual([true, false, false, true, false, false]);
});
