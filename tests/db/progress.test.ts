import { randomFrom } from "../unit/random";
import { randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import sharp from "sharp";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Answers } from "@/features/onboarding/steps";
import { testDatabase } from "./setup";

process.env.DATABASE_URL = testDatabase();

/** Who is signed in. Only sign-in and page refreshing are faked; everything else is the real server code. */
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/session", async () => {
  const { db } = await import("@/lib/db");
  return {
    getUser: async () => (session.userId ? { id: session.userId } : null),
    requireUser: async () => ({ id: session.userId, profile: await db().profile.findUniqueOrThrow({ where: { userId: session.userId } }) }),
  };
});

const { db } = await import("@/lib/db");
const { addDays, dayIn } = await import("@/lib/days");
const { applyAnswers } = await import("@/features/onboarding/apply");
const { skipWorkout, undoPlanChange } = await import("@/features/plan/actions");
const actions = await import("@/features/progress/actions");
const queries = await import("@/features/progress/queries");
const { loadUsuals } = await import("@/features/progress/server");
const { checkSet, usualWith } = await import("@/features/progress/typos");
const { MOST_PHOTOS } = await import("@/features/progress/photos");
const { sessionSchema } = await import("@/features/workout/schema");
const { getBundle, getLog, loadCards, saveSession } = await import("@/features/workout/server");
const { GET: exportData } = await import("@/app/api/export/route");
const photoList = await import("@/app/api/photos/route");
const photoOne = await import("@/app/api/photos/[id]/route");
const workoutOne = await import("@/app/api/workouts/[id]/route");
const result = await import("@/app/api/workouts/[id]/result/route");

const today = dayIn("Asia/Kolkata");
const ago = (days: number) => addDays(today, -days);

/** Made up: trains at home with dumbbells and a bar. */
const answers = (age: number): Answers => ({
  you: { units: "METRIC", age, sex: "FEMALE", heightCm: 168, weightKg: 64 },
  shape: { physique: "average", waistCm: null, bodyFatPct: null },
  goal: { goal: "muscle", priorityGroups: [], targetWeightKg: null },
  level: { experience: "some", activity: "sitting" },
  week: { days: [1, 2, 3, 4, 5, 6, 7], minutes: 45 },
  place: { location: "home", gymDays: [], home: ["pullup_bar", "chair"], gym: [], kg: { band: [], dumbbells: [], kettlebell: [] } },
  limits: { limitations: [], avoid: [] },
  food: { dietType: "everything", eggs: true, dairy: true, allergies: [], dislikes: [] },
  meals: { cuisines: [], mealsPerDay: 3, cookingMinutes: 30, budget: "low" },
} as Answers);

const people: string[] = [];
async function newPerson(age = 30) {
  const id = `db-test-${randomUUID()}`;
  people.push(id);
  const all = answers(age);
  await db().user.create({ data: { id, name: "Test person", email: `${id}@example.com`, profile: { create: {} } } });
  await db().onboardingDraft.create({ data: { userId: id, answers: all } });
  await applyAnswers(id, today, all, "restart");
  return id;
}
const person = async (id: string) => ({ id, profile: await db().profile.findUniqueOrThrow({ where: { userId: id } }) });
type Sets = { amount: number; loadKg?: number | null; inReserve?: number | null; confirmed?: boolean }[];
/** Saves a finished workout the way a phone sends it. */
async function train(userId: string, daysAgo: number, exercises: Record<string, Sets>, more: { key?: string; id?: string; status?: string; low?: number; high?: number; editedAt?: string; location?: "home" | "gym" } = {}) {
  const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const input = sessionSchema.parse({
    id: more.id ?? randomUUID(), plannedKey: more.key ?? null, day: ago(daysAgo), title: "Test workout", location: more.location ?? "home", status: more.status ?? "completed", notes: "", startedAt: at, finishedAt: at, editedAt: more.editedAt ?? at,
    exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({ exerciseId, targetSets: sets.length, low: more.low ?? 8, high: more.high ?? 12, restSec: 60, inReserve: 2, sets: sets.map((set) => ({ loadKg: null, inReserve: null, doneAt: at, ...set })) })),
  });
  expect(await saveSession(userId, input)).toBe("saved");
  return input.id;
}
const times = (count: number, amount: number, loadKg: number | null = null): Sets => Array.from({ length: count }, () => ({ amount, loadKg }));
const BENCH = "dumbbell-bench-press";

let me = "";
let other = "";
beforeEach(async () => {
  [me, other] = await Promise.all([newPerson(), newPerson()]);
  session.userId = me;
});
afterEach(async () => { await db().user.deleteMany({ where: { id: { in: people.splice(0) } } }); });
afterAll(() => db().$disconnect());

describe("coming back to an exercise", () => {
  it("knows a break from weeks with other training", async () => {
    const ask = async () => (await loadCards(me, [BENCH], { place: "home", units: "METRIC", today, targets: new Map() })).get(BENCH)!.next!;
    for (const days of [84, 56, 28]) await train(me, days, { [BENCH]: times(3, 12, 10) });
    await train(me, 1, { "push-up": times(3, 10) });
    expect((await ask()).kind).toBe("return");
    for (let days = 80; days > 0; days -= 10) await train(me, days, { "push-up": times(3, 10) });
    expect(await ask()).toMatchObject({ kind: "repeat", sets: [{ amount: 12, loadKg: 10 }, {}, {}] });
  });
});

describe("weight that isn't logged", () => {
  it("adds the first weight to an empty bar, belt or bag", async () => {
    const ids = ["t-bar-row", "landmine-press", "weighted-pull-up", "backpack-push-up"];
    for (const days of [6, 3]) await train(me, days, Object.fromEntries(ids.map((id) => [id, times(3, 20, 0)])), { location: "gym" });
    const cards = await loadCards(me, ids, { place: "gym", units: "METRIC", today, targets: new Map() });
    for (const id of ids) expect(cards.get(id)!.advice, id).toMatchObject({ kind: "load", sets: [{ loadKg: 1 }, {}, {}] });
    // The next plates are not taken for a slip.
    await train(me, 1, Object.fromEntries(ids.map((id) => [id, times(3, 8, 10)])), { location: "gym" });
    expect(await queries.getChecks(me)).toEqual([]);
  });
});

describe("training in two places", () => {
  it("suggests from the same place, also when the other one is more recent", async () => {
    await train(me, 20, { [BENCH]: times(3, 9, 40) }, { location: "gym" });
    // More home workouts than are read for one place.
    for (let days = 19; days > 0; days -= 2) await train(me, days, { [BENCH]: times(3, 10, 10) });
    const ask = async (place: "home" | "gym") => (await loadCards(me, [BENCH], { place, units: "METRIC", today, targets: new Map() })).get(BENCH)!;
    expect(await ask("gym")).toMatchObject({ next: { sets: [{ amount: 10, loadKg: 40 }, {}, {}] }, last: { sets: [{ loadKg: 40 }, {}, {}] } });
    expect(await ask("home")).toMatchObject({ next: { sets: [{ amount: 11, loadKg: 10 }, {}, {}] }, last: { sets: [{ loadKg: 10 }, {}, {}] } });
  });
});

describe("numbers that look mistyped", () => {
  it("are left out of records until the person answers, and the answer stays", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    const id = await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 22.5 }, { amount: 10, loadKg: 225 }] });
    const [check, ...rest] = await queries.getChecks(me);
    expect(rest).toEqual([]);
    expect(check).toMatchObject({ workoutId: id, set: 1, loadKg: 225, doubt: "load", guess: 22.5 });
    const heaviest = async () => (await queries.getRecords(me)).find((record) => record.kind === "weight")?.value;
    expect(await heaviest()).toBe(22.5);
    expect((await queries.getExerciseHistory(me, BENCH))!.points.at(-1)!.best.loadKg).toBe(22.5);

    expect(await actions.answerCheck(check!, { right: true })).toMatchObject({ ok: true });
    expect(await queries.getChecks(me)).toEqual([]);
    expect(await heaviest()).toBe(225);
    // The same workout sent again, by a phone that doesn't know about the answer.
    await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 22.5 }, { amount: 10, loadKg: 225 }] }, { id, editedAt: new Date().toISOString() });
    expect(await queries.getChecks(me)).toEqual([]);
    // Editing the log changes the record with it.
    await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 22.5 }, { amount: 10, loadKg: 25 }] }, { id, editedAt: new Date().toISOString() });
    expect(await heaviest()).toBe(25);
  });
  it("can be corrected, and an older copy on a phone can't undo that", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    const id = await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 200 }] });
    const sent = (await getLog(me, id))!;
    const [check] = await queries.getChecks(me);
    expect(await actions.answerCheck(check!, { amount: 10, loadKg: 20 })).toEqual({ ok: true, note: "Corrected." });
    expect((await getLog(me, id))!.exercises[0]!.sets[0]).toMatchObject({ amount: 10, loadKg: 20, confirmed: true });
    expect(await saveSession(me, sessionSchema.parse(sent))).toBe("older");
    expect(await actions.answerCheck(check!, { right: true })).toMatchObject({ ok: false });
    // A phone that really changed something later is saved. If it still holds the slip, that is asked about again and never counted.
    expect(await saveSession(me, sessionSchema.parse({ ...sent, notes: "Later", editedAt: new Date(Date.parse(sent.editedAt) + 60_000).toISOString() }))).toBe("saved");
    expect(await queries.getChecks(me)).toMatchObject([{ workoutId: id, loadKg: 200 }]);
  });
  it("are found in workouts from before this existed", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    const id = await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 200 }] });
    await db().setLog.updateMany({ where: { exerciseLog: { workoutId: id } }, data: { doubt: null, guess: null } });
    await db().workoutLog.updateMany({ where: { userId: me }, data: { checkedBy: null } });
    expect(await queries.getChecks(me)).toMatchObject([{ loadKg: 200, guess: 20 }]);
  });
  it("doesn't turn right numbers into doubtful ones when another is answered", async () => {
    const row = "dumbbell-row";
    // The row grows a lot over the weeks. The press has two slips near the start and one at the end.
    for (let week = 0; week < 12; week++) await train(me, 90 - week * 7, { [BENCH]: [{ amount: 10, loadKg: [1, 2, 11].includes(week) ? 400 : 40 }, ...times(2, 10, 40)], [row]: times(3, 10, 10 + week * 4) });
    const checks = await queries.getChecks(me);
    expect(checks.map(({ exerciseId, loadKg }) => [exerciseId, loadKg])).toEqual(times(3, 0).map(() => [BENCH, 400]));
    expect(await actions.answerCheck(checks[1]!, { amount: 10, loadKg: 40 })).toMatchObject({ ok: true });
    expect(await queries.getChecks(me)).toEqual([checks[0], checks[2]]);
  });
  it("lets a phone with a slow clock, or sets logged before the answer, still be saved", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    const at = new Date(Date.now() - 2 * 3_600_000).toISOString();
    const id = await train(me, 1, { [BENCH]: [{ amount: 10, loadKg: 200 }] }, { editedAt: at });
    const [check] = await queries.getChecks(me);
    for (const answer of [{ amount: 10, loadKg: 20 }, null]) {
      if (answer) expect(await actions.answerCheck(check!, answer)).toMatchObject({ ok: true });
      // An hour behind, so earlier than the answer but later than what it sent before.
      await train(me, 1, { [BENCH]: [{ amount: 10, loadKg: 20 }, { amount: answer ? 9 : 8, loadKg: 20 }] }, { id, editedAt: new Date(Date.parse(at) + (answer ? 60_000 : 120_000)).toISOString() });
      expect((await getLog(me, id))!.exercises[0]!.sets.map((set) => set.amount)).toEqual([10, answer ? 9 : 8]);
    }
    const again = await train(me, 1, { [BENCH]: [{ amount: 10, loadKg: 200 }] }, { editedAt: at });
    const before = (await getLog(me, again))!.editedAt;
    await actions.answerCheck((await queries.getChecks(me))[0]!, { right: true });
    expect((await getLog(me, again))!.editedAt).toBe(before);
  });
  it("sends the newer copy back instead of calling an older one saved", async () => {
    const id = await train(me, 1, { [BENCH]: times(2, 10, 20) });
    const log = (await getLog(me, id))!;
    const old = { ...log, editedAt: new Date(Date.parse(log.editedAt) - 1000).toISOString() };
    const reply = await workoutOne.PUT(new Request("http://localhost", { method: "PUT", headers: { "x-owner": me }, body: JSON.stringify(old) }), { params: Promise.resolve({ id }) });
    expect(await reply.json()).toMatchObject({ result: "older", session: { id, editedAt: log.editedAt } });
  });
  it("are looked for again after an older version of the app changed a workout", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    const id = await train(me, 2, { [BENCH]: times(1, 10, 20) });
    await db().setLog.updateMany({ where: { exerciseLog: { workoutId: id } }, data: { loadKg: 200 } });
    await db().workoutLog.update({ where: { id }, data: { editedAt: new Date() } });
    expect(await queries.getChecks(me)).toMatchObject([{ workoutId: id, loadKg: 200 }]);
  });
  it("finds the same in many workouts at once as one after another, and quickly", async () => {
    const random = randomFrom(11);
    const exercises = ["dumbbell-bench-press", "dumbbell-row", "goblet-squat", "push-up", "plank"];
    const logged: Date[] = [];
    for (let index = 0; index < 600; index++) {
      // Some start at the same moment, some are only started, and some sets have slips or an answer.
      if (random() > 0.1 || !index) logged.push(new Date(Date.now() - (601 - index) * 43_200_000));
      const at = logged.at(-1)!;
      await db().workoutLog.create({ data: { id: randomUUID(), userId: me, day: new Date(`${at.toISOString().slice(0, 10)}T00:00:00Z`), title: "t", location: "home", status: random() < 0.1 ? "active" : "completed", startedAt: at, editedAt: at, exercises: { create: exercises.map((exerciseId, position) => ({
        exerciseId, position, name: exerciseId, loadType: position > 2 ? "bodyweight" : "weight", timed: position === 4, perSide: false, targetSets: 4, low: 8, high: 12, restSec: 60, inReserve: 2,
        sets: { create: [0, 1, 2, 3].map((place) => ({ position: place, amount: Math.round(8 + random() * 4) * (random() < 0.03 ? 10 : 1), loadKg: position > 2 ? null : Math.round(10 + index / 15 + random() * 5) * (random() < 0.03 ? 10 : random() < 0.03 ? 0.1 : 1), confirmed: random() < 0.02, doneAt: at })) },
      })) } } });
    }
    const start = performance.now();
    await queries.getChecks(me);
    const took = performance.now() - start;
    // One query for each workout, as slow as it is simple: nothing before it can still change.
    const workouts = await db().workoutLog.findMany({ where: { userId: me }, orderBy: { startedAt: "asc" }, include: { exercises: { orderBy: { position: "asc" }, include: { exercise: true, sets: { orderBy: { position: "asc" } } } } } });
    let doubts = 0;
    for (const workout of workouts) {
      const usuals = await loadUsuals(db(), me, exercises, workout.startedAt);
      for (const { exerciseId, name, loadType, timed, high, exercise, sets } of workout.exercises) {
        let usual = usuals.get(exerciseId) ?? null;
        for (const set of sets) {
          const found = set.confirmed ? null : checkSet(set, { loadType: loadType as "weight", name, timed, high, pattern: exercise.pattern as "squat", usual, bodyKg: 64 });
          expect([set.doubt, set.guess]).toEqual([found?.field ?? null, found?.guess ?? null]);
          usual = usualWith(usual, [set]);
          if (found) doubts++;
        }
      }
    }
    expect(doubts).toBeGreaterThan(100);
    expect(took).toBeLessThan(2500);
    if (process.env.SHOW) appendFileSync(process.env.SHOW, `first check ${Math.round(took)} ms, ${doubts} doubts\n`);
  }, 90_000);
  it("accepts a yes given on the phone", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 200, confirmed: true }] });
    expect(await queries.getChecks(me)).toEqual([]);
  });
});

describe("the next workout", () => {
  const upcoming = async (userId: string) => (await db().plannedWorkout.findMany({ where: { version: { plan: { userId } } }, orderBy: [{ version: { number: "desc" } }, { day: "asc" }], include: { exercises: { include: { exercise: true }, orderBy: { position: "asc" } } } }));
  it("starts from suggested numbers that the phone can keep", async () => {
    const workout = (await upcoming(me))[0]!;
    const item = workout.exercises.find(({ exercise }) => exercise.loadType === "bodyweight" && !exercise.timed)!;
    expect((await getBundle(await person(me), workout.key))!.exercises[0]!.next!.kind).toBe("first");
    await train(me, 3, { [item.exerciseId]: times(item.sets, item.low) }, { low: item.low, high: item.high });
    const bundle = (await getBundle(await person(me), workout.key))!;
    const card = bundle.exercises.find((one) => one.exerciseId === item.exerciseId)!;
    expect(card.next).toMatchObject({ kind: "reps" });
    expect(card.next!.sets).toEqual(times(item.sets, item.low + 1));
    expect(card.later!.map(({ from }) => from)).toEqual([18, 32, 67].map((days) => addDays(today, days)));
    expect(card.bests).toEqual([{ loadKg: null, most: item.low, upTo12: item.low <= 12 ? item.low : null }]);
    expect(bundle.bodyKg).toBe(64);
    expect(JSON.stringify(bundle)).not.toContain("\"advice\"");
    // Someone else's training never shows up.
    expect((await queries.getSuggestions(other, (await upcoming(other))[0]!.key, today, "METRIC"))[item.exerciseId]?.next.kind ?? "first").toBe("first");
    expect(await queries.getSuggestions(other, workout.key, today, "METRIC")).toEqual({});
  });

  async function readyForMore() {
    const workouts = (await upcoming(me)).filter((workout) => !workout.recovery);
    for (const item of workouts.flatMap((workout) => workout.exercises)) {
      if (item.exercise.loadType !== "bodyweight") continue;
      const top = { [item.exerciseId]: times(4, item.high) };
      const ids = [await train(me, 6, top, { low: item.low, high: item.high }), await train(me, 3, top, { low: item.low, high: item.high })];
      const offer = (await queries.getWorkoutResult({ id: me, units: "METRIC", today }, ids[1]!))!.offers[0];
      if (offer) return { offer, id: ids[1]! };
      await db().workoutLog.deleteMany({ where: { id: { in: ids } } });
    }
    throw new Error("No exercise in the plan has a harder version");
  }
  it("changes to a harder exercise only after a yes, and that can be undone", async () => {
    const { offer } = await readyForMore();
    const using = async (exerciseId: string) => { const version = await db().planVersion.findFirstOrThrow({ where: { plan: { userId: me } }, orderBy: { number: "desc" }, include: { workouts: { include: { exercises: true } } } }); return version.workouts.filter((workout) => workout.exercises.some((item) => item.exerciseId === exerciseId)).length; };
    const before = [await using(offer.from), await using(offer.to)];
    expect(await actions.acceptOffer(offer.from, "barbell-back-squat")).toMatchObject({ ok: false });
    session.userId = other;
    expect(await actions.acceptOffer(offer.from, offer.to)).toMatchObject({ ok: false });
    session.userId = me;
    expect([await using(offer.from), await using(offer.to)]).toEqual(before);
    expect(await actions.acceptOffer(offer.from, offer.to)).toMatchObject({ ok: true });
    expect(await using(offer.from)).toBeLessThan(before[0]!);
    expect(await using(offer.to)).toBeGreaterThan(before[1]!);
    await undoPlanChange();
    expect([await using(offer.from), await using(offer.to)]).toEqual(before);
  });
  it("doesn't ask again for four weeks after a no", async () => {
    const { offer, id } = await readyForMore();
    expect(await actions.declineOffer(offer.from, offer.to)).toMatchObject({ ok: true });
    const offers = async () => (await queries.getWorkoutResult({ id: me, units: "METRIC", today }, id))!.offers.map((item) => item.to);
    expect(await offers()).not.toContain(offer.to);
    await db().offerAnswer.updateMany({ where: { userId: me }, data: { declinedAt: new Date(Date.now() - 29 * 86_400_000) } });
    expect(await offers()).toContain(offer.to);
  });
});

describe("progress", () => {
  it("adds up the week, the month and the streak from the person's own logs", async () => {
    const key = (await db().plannedWorkout.findFirstOrThrow({ where: { version: { plan: { userId: me } }, day: new Date(`${today}T00:00:00Z`) } })).key;
    const id = await train(me, 0, { "push-up": times(3, 10) }, { key });
    const week = await queries.getWeek(me, today);
    expect(week.workouts.find((entry) => entry.logId === id)).toMatchObject({ state: "done", key, plannedFor: null });
    expect(week.sets.done).toBe(3);
    expect(week.sets.groups.find(({ group }) => group === "chest")!.done).toBe(3);
    expect((await queries.getMonth(me, today.slice(0, 7), today)).entries.some((entry) => entry.logId === id)).toBe(true);
    expect((await queries.getMonth(me, "nonsense", today)).month).toBe(today.slice(0, 7));
    expect(await queries.getWeeklySets(me, today, 3)).toHaveLength(3);

    const theirs = await queries.getWeek(other, today);
    expect([theirs.sets.done, theirs.workouts.some((entry) => entry.logId)]).toEqual([0, false]);
    expect((await queries.getMonth(other, today.slice(0, 7), today)).entries.some((entry) => entry.logId)).toBe(false);
  });
  it("shows records and one exercise over time, to nobody else", async () => {
    await train(me, 20, { [BENCH]: times(2, 8, 20) });
    await train(me, 10, { [BENCH]: times(2, 10, 20) });
    const id = await train(me, 1, { [BENCH]: [{ amount: 8, loadKg: 22.5 }, { amount: 20, loadKg: 10 }] });
    const history = (await queries.getExerciseHistory(me, BENCH))!;
    expect(history).toMatchObject({ measure: "oneRepMax", points: [{ value: 25.3 }, { value: 26.7 }, { value: 28.5, best: { amount: 8, loadKg: 22.5 }, sets: 2 }] });
    expect((await queries.getWorkoutResult({ id: me, units: "METRIC", today }, id))!.records.map(({ kind, value, before }) => [kind, value, before])).toEqual([["weight", 22.5, 20], ["oneRepMax", 28.5, 26.7]]);
    expect(await queries.getRecords(me)).toMatchObject([{ kind: "weight", workoutId: id }, { kind: "oneRepMax", workoutId: id }]);

    expect(await queries.getRecords(other)).toEqual([]);
    expect((await queries.getExerciseHistory(other, BENCH))!.points).toEqual([]);
    session.userId = other;
    expect((await result.GET(new Request("http://localhost"), { params: Promise.resolve({ id }) })).status).toBe(404);
    session.userId = me;
    expect(await (await result.GET(new Request("http://localhost"), { params: Promise.resolve({ id }) })).json()).toMatchObject({ records: [{ kind: "weight" }, { kind: "oneRepMax" }], checks: [] });
    const own = await db().exercise.create({ data: { ...(await db().exercise.findUniqueOrThrow({ where: { id: BENCH }, omit: { id: true } })), ownerId: me, name: "Made-up press" } });
    expect(await queries.getExerciseHistory(me, own.id)).not.toBeNull();
    expect(await queries.getExerciseHistory(other, own.id)).toBeNull();
  });
  it("does not let anyone answer for someone else", async () => {
    await train(me, 9, { [BENCH]: times(3, 10, 20) });
    await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 200 }] });
    const [check] = await queries.getChecks(me);
    session.userId = other;
    expect(await queries.getChecks(other)).toEqual([]);
    expect(await actions.answerCheck(check!, { right: true })).toMatchObject({ ok: false });
    expect(await queries.getChecks(me)).toHaveLength(1);
  });
  it("keeps the reason for skipping, if it is a known one", async () => {
    const keys = (await db().plannedWorkout.findMany({ where: { version: { plan: { userId: me } } }, orderBy: { day: "asc" }, take: 2 })).map((workout) => workout.key);
    await skipWorkout(keys[0]!, "ill");
    await skipWorkout(keys[1]!, "<script>" as "ill");
    expect((await db().workoutLog.findMany({ where: { userId: me }, orderBy: { day: "asc" } })).map((log) => log.skipReason)).toEqual(["ill", null]);
  });
});

describe("measurements", () => {
  it("are added, changed and deleted one day at a time", async () => {
    expect(await actions.saveMeasurement({ day: ago(7), weightKg: 64.5, waistCm: 75 })).toMatchObject({ ok: true });
    expect(await actions.saveMeasurement({ day: ago(7), bodyFatPct: 25 })).toMatchObject({ ok: true });
    expect((await queries.getBody(me, today)).entries[0]).toMatchObject({ day: ago(7), weightKg: 64.5, waistCm: 75, bodyFatPct: 25 });
    await actions.saveMeasurement({ day: ago(7), waistCm: null });
    expect((await queries.getBody(me, today)).entries[0]).toMatchObject({ weightKg: 64.5, waistCm: null, bodyFatPct: 25 });
    expect((await queries.getBody(other, today)).entries).toHaveLength(1);
    await actions.deleteMeasurement(ago(7));
    expect((await queries.getBody(me, today)).entries.map((entry) => entry.day)).toEqual([today]);
  });
  it("asks about a surprising weight and refuses impossible ones", async () => {
    expect(await actions.saveMeasurement({ day: ago(1), weightKg: 84 })).toMatchObject({ ok: false, ask: true });
    expect(await actions.saveMeasurement({ day: ago(1), weightKg: 84, sure: true })).toMatchObject({ ok: true });
    for (const wrong of [{ day: addDays(today, 1), weightKg: 64 }, { day: today, weightKg: 640 }, { day: today }, { day: "soon", weightKg: 64 }]) expect(await actions.saveMeasurement(wrong)).toMatchObject({ ok: false });
  });
  it("keeps the one weight food targets are worked out from", async () => {
    expect(await actions.deleteMeasurement(today)).toMatchObject({ ok: false });
    expect(await actions.saveMeasurement({ day: today, weightKg: null, waistCm: 75 })).toMatchObject({ ok: false });
    await actions.saveMeasurement({ day: ago(3), weightKg: 64 });
    expect(await actions.deleteMeasurement(today)).toMatchObject({ ok: true });
  });
});

describe("progress photos", () => {
  /** A made-up picture with a place and a camera hidden in it. */
  const picture = () => sharp({ create: { width: 2400, height: 1200, channels: 3, background: "#808080" } }).jpeg().withExif({ IFD0: { Make: "HiddenCamera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1" } }).withMetadata({ orientation: 6 }).toBuffer();
  const post = (body: Buffer | string, query = `day=${today}&view=side`, headers: Record<string, string> = { "sec-fetch-site": "same-origin" }) => photoList.POST(new Request(`http://localhost/api/photos?${query}`, { method: "POST", body: typeof body === "string" ? body : new Uint8Array(body), headers }));
  const one = (id: string) => ({ params: Promise.resolve({ id }) });
  const read = (id: string, size = "") => photoOne.GET(new Request(`http://localhost/api/photos/${id}${size}`), one(id));
  const add = async () => ((await (await post(await picture())).json()) as { id: string }).id;

  it("are redrawn without hidden details and sent only to their owner", async () => {
    const source = await picture();
    expect((await sharp(source).metadata()).orientation).toBe(6);
    expect(source.includes("HiddenCamera")).toBe(true);
    const id = await add();
    const reply = await read(id);
    expect([reply.status, reply.headers.get("content-type"), reply.headers.get("cache-control")]).toEqual([200, "image/webp", "private, no-store"]);
    const bytes = Buffer.from(await reply.arrayBuffer());
    const details = await sharp(bytes).metadata();
    // Turned upright, as the camera said, before that note was dropped.
    expect([details.width, details.height, details.exif, details.xmp, details.iptc]).toEqual([800, 1600, undefined, undefined, undefined]);
    expect(bytes.includes("HiddenCamera")).toBe(false);
    expect((await sharp(Buffer.from(await (await read(id, "?size=small")).arrayBuffer())).metadata()).height).toBe(480);
    expect(await queries.getPhotos(me, today)).toMatchObject({ allowed: true, photos: [{ id, day: today, view: "side" }] });

    session.userId = other;
    expect((await read(id)).status).toBe(404);
    expect((await queries.getPhotos(other, today)).photos).toEqual([]);
    await photoOne.DELETE(new Request("http://localhost", { method: "DELETE" }), one(id));
    session.userId = "";
    expect((await read(id)).status).toBe(404);
    expect((await post(source)).status).toBe(401);
    session.userId = me;
    expect((await read(id)).status).toBe(200);
    expect((await photoOne.DELETE(new Request("http://localhost", { method: "DELETE", headers: { "sec-fetch-site": "cross-site" } }), one(id))).status).toBe(403);
    await photoOne.DELETE(new Request("http://localhost", { method: "DELETE" }), one(id));
    expect((await read(id)).status).toBe(404);
  });
  it("refuse other websites, other files, other days and files that are too big", async () => {
    const source = await picture();
    expect((await post(source, undefined, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await post("<svg xmlns='http://www.w3.org/2000/svg' width='9' height='9'/>")).status).toBe(415);
    expect((await post("not a picture")).status).toBe(415);
    expect((await post(source, `day=${addDays(today, 1)}`)).status).toBe(422);
    expect((await post(source, `day=${today}&view=other`)).status).toBe(422);
    expect((await post(Buffer.alloc(20 * 1024 * 1024 + 1))).status).toBe(413);
    expect(await db().progressPhoto.count({ where: { userId: me } })).toBe(0);
  });
  it("stop at a limit for each day and in total", async () => {
    const source = await picture();
    const row = { userId: me, day: new Date(`${today}T00:00:00Z`), view: "front", type: "image/webp", width: 1, height: 1, bytes: new Uint8Array(1), small: new Uint8Array(1) };
    await db().progressPhoto.createMany({ data: Array.from({ length: 24 }, () => row) });
    expect((await post(source)).status).toBe(429);
    await db().progressPhoto.createMany({ data: Array.from({ length: MOST_PHOTOS - 24 }, () => ({ ...row, createdAt: new Date("2030-01-01") })) });
    expect((await post(source)).status).toBe(409);
  });
  it("are for adults only, whatever the phone asks for", async () => {
    session.userId = await newPerson(17);
    expect(await queries.getPhotos(session.userId, today)).toMatchObject({ allowed: false, photos: [] });
    expect((await post(await picture())).status).toBe(403);
    session.userId = me;
    const id = await add();
    await db().profile.update({ where: { userId: me }, data: { bornOn: new Date(`${ago(365 * 17)}T00:00:00Z`) } });
    expect((await read(id)).status).toBe(404);
    await photoOne.DELETE(new Request("http://localhost", { method: "DELETE" }), one(id));
    expect(await db().progressPhoto.count({ where: { userId: me } })).toBe(0);
  });
  it("are in the export with everything else, and gone with the account", async () => {
    const ids = [await add(), await add()];
    await train(me, 2, { [BENCH]: [{ amount: 10, loadKg: 900 }] });
    await actions.declineOffer("push-up", "band-push-up");
    const data = JSON.parse(await (await exportData()).text());
    expect(data.progressPhotos).toHaveLength(2);
    expect((await sharp(Buffer.from(data.progressPhotos[0].base64, "base64")).metadata()).format).toBe("webp");
    expect(data.workouts[0].exercises[0].sets[0]).toMatchObject({ loadKg: 900, doubt: "load", confirmed: false });
    expect(data.offerAnswers).toMatchObject([{ fromId: "push-up", toId: "band-push-up" }]);
    expect(JSON.stringify(data)).not.toContain(other);
    session.userId = other;
    expect(JSON.parse(await (await exportData()).text())).toMatchObject({ progressPhotos: [], workouts: [], offerAnswers: [] });
    await db().user.delete({ where: { id: me } });
    expect([await db().progressPhoto.count({ where: { id: { in: ids } } }), await db().offerAnswer.count({ where: { userId: me } }), await db().workoutLog.count({ where: { userId: me } })]).toEqual([0, 0, 0]);
  });
});
