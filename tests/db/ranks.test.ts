import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { testDatabase } from "./setup";

process.env.DATABASE_URL = testDatabase();

/** Who is signed in. Only sign-in, page refreshing and React's per-request cache are faked; everything else is the real server code. */
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T>(work: T) => work }));
vi.mock("@/lib/session", async () => {
  const { db } = await import("@/lib/db");
  return {
    getUser: async () => (session.userId ? { id: session.userId } : null),
    requireUser: async () => ({ id: session.userId, profile: await db().profile.findUniqueOrThrow({ where: { userId: session.userId } }) }),
  };
});

const { db } = await import("@/lib/db");
const { addDays, dayIn, weekdayOf } = await import("@/lib/days");
const { RANKS_VERSION } = await import("@/features/ranks/config");
const { getExerciseRank, getRanks, getRankUps, ranksOrNull } = await import("@/features/ranks/queries");
const pauseActions = await import("@/features/pause/actions");
const { getPauses } = await import("@/features/pause/queries");
const progress = await import("@/features/progress/actions");
const { getSuggestions, getWeek } = await import("@/features/progress/queries");
const { nextStepText } = await import("@/features/ranks/text");
const { sessionSchema } = await import("@/features/workout/schema");
const { getLog, loadCards, saveSession } = await import("@/features/workout/server");
const { GET: exportData } = await import("@/app/api/export/route");
const workoutOne = await import("@/app/api/workouts/[id]/route");

const ZONE = "Asia/Kolkata";
const today = dayIn(ZONE);
const ago = (days: number) => addDays(today, -days);
const BENCH = "barbell-bench-press";

/** Made up: 75 kg and 30 years old. */
const people: string[] = [];
async function newPerson() {
  const id = `db-test-${randomUUID()}`;
  people.push(id);
  await db().user.create({ data: { id, name: "Test person", email: `${id}@example.com`, profile: { create: { sex: "MALE", bornOn: new Date(`${Number(today.slice(0, 4)) - 31}-01-01T00:00:00Z`), timeZone: ZONE } } } });
  await db().measurement.create({ data: { userId: id, day: new Date(`${ago(900)}T00:00:00Z`), weightKg: 75 } });
  return id;
}
const person = (id: string) => ({ id, profile: { timeZone: ZONE } });
type Sets = { amount: number; loadKg?: number | null; inReserve?: number | null; confirmed?: boolean }[];
async function train(userId: string, daysAgo: number, exercises: Record<string, Sets>, more: { id?: string; status?: string; editedAt?: string } = {}) {
  const at = new Date(Date.now() - daysAgo * 86_400_000).toISOString();
  const input = sessionSchema.parse({
    id: more.id ?? randomUUID(), plannedKey: null, day: ago(daysAgo), title: "Test workout", location: "gym", status: more.status ?? "completed", notes: "", startedAt: at, finishedAt: at, editedAt: more.editedAt ?? at,
    exercises: Object.entries(exercises).map(([exerciseId, sets]) => ({ exerciseId, targetSets: sets.length, low: 8, high: 12, restSec: 60, inReserve: 2, sets: sets.map((set) => ({ loadKg: null, inReserve: null, doneAt: at, ...set })) })),
  });
  expect(await saveSession(userId, input)).toBe("saved");
  return input.id;
}
const bench = (loadKg: number, amount = 8) => ({ [BENCH]: [{ amount, loadKg }, { amount, loadKg }] });
const chest = async (id = me) => (await getRanks(person(id))).groups.chest;
const stored = (id = me) => db().rankState.findUnique({ where: { userId: id } });

let me = "";
let other = "";
beforeEach(async () => {
  [me, other] = await Promise.all([newPerson(), newPerson()]);
  session.userId = me;
});
afterEach(async () => { await db().user.deleteMany({ where: { id: { in: people.splice(0) } } }); });
afterAll(() => db().$disconnect());

describe("ranks on the server", () => {
  it("come from the person's own finished workouts only", async () => {
    for (const days of [9, 6, 3]) await train(other, days, bench(100));
    await train(me, 9, bench(60));
    await train(me, 6, bench(60));
    await train(me, 3, bench(60), { status: "active" });
    expect(await chest()).toMatchObject({ current: null, sessions: 2, missing: { workouts: 1 } });
    const last = await train(me, 2, bench(60));
    const mine = await chest();
    expect(mine.current).not.toBeNull();
    expect(mine.why.every((item) => item.loadKg === 60)).toBe(true);
    expect((await chest(other)).current!.level).toBeGreaterThan(mine.current!.level);
    expect(await getRankUps(person(me), last)).toContainEqual({ group: "chest", from: null, to: expect.objectContaining({ label: mine.current!.label }) });
    expect(await getRankUps(person(other), last)).toEqual([]);
  });
  it("follow an edited and a deleted workout, and so does the highest", async () => {
    for (const days of [20, 17, 14]) await train(me, days, bench(50));
    const before = await chest();
    const ids = [];
    for (const days of [9, 6, 3]) ids.push(await train(me, days, bench(70)));
    const after = await chest();
    expect(after.highest!.level).toBeGreaterThan(before.highest!.level);
    expect(after.history.length).toBeGreaterThan(before.history.length);
    await train(me, 3, bench(50), { id: ids[2], editedAt: new Date().toISOString() });
    expect((await chest()).highest!.level).toBeLessThan(after.highest!.level);
    session.userId = other;
    await workoutOne.DELETE(new Request("http://localhost"), { params: Promise.resolve({ id: ids[0]! }) });
    expect(await getLog(me, ids[0]!)).not.toBeNull();
    session.userId = me;
    for (const id of ids) await workoutOne.DELETE(new Request("http://localhost"), { params: Promise.resolve({ id }) });
    expect(await chest()).toEqual(before);
  });
  it("give the same answer every time and store it only when something changed", async () => {
    for (const days of [9, 6, 3]) await train(me, days, bench(60));
    const first = await getRanks(person(me));
    const row = await stored();
    expect(await getRanks(person(me))).toEqual(first);
    expect(await stored()).toEqual(row);
    await db().rankState.delete({ where: { userId: me } });
    expect(await getRanks(person(me))).toEqual(first);
    const all = await Promise.all(Array.from({ length: 4 }, () => getRanks(person(me))));
    for (const one of all) expect(one).toEqual(first);
  });
  it("leave a suspected typing mistake out until it is answered", async () => {
    for (const days of [12, 9, 6]) await train(me, days, bench(60));
    const before = await chest();
    const id = await train(me, 3, { [BENCH]: [{ amount: 8, loadKg: 600 }] });
    const doubted = await chest();
    expect(doubted.current).toEqual(before.current);
    expect(doubted.leftOut.typos).toBe(1);
    expect(await progress.answerCheck({ workoutId: id, exercise: 0, set: 0, amount: 8, loadKg: 600 }, { amount: 8, loadKg: 62.5 })).toMatchObject({ ok: true });
    const fixed = await chest();
    expect(fixed.leftOut.typos).toBe(0);
    expect(fixed.why.some((item) => item.loadKg === 62.5)).toBe(true);
  });
  it("notice a weigh-in and the setup, and leave out a mistyped weight", async () => {
    for (const days of [9, 6, 3]) await train(me, days, bench(60));
    const before = await chest();
    for (const [days, kg] of [[10, 75], [9, 75], [8, 75]] as const) await db().measurement.create({ data: { userId: me, day: new Date(`${ago(days)}T00:00:00Z`), weightKg: kg } });
    await db().measurement.create({ data: { userId: me, day: new Date(`${ago(6)}T00:00:00Z`), weightKg: 175 } });
    expect((await chest()).current).toEqual(before.current);
    expect(await progress.saveMeasurement({ day: ago(9), weightKg: 79 })).toMatchObject({ ok: true });
    expect((await chest()).current!.level).toBeLessThan(before.current!.level);
    await db().profile.update({ where: { userId: me }, data: { sex: null } });
    const ranks = await getRanks(person(me));
    expect(ranks.notes).toEqual(["sex"]);
    await db().measurement.deleteMany({ where: { userId: me } });
    expect(await chest()).toMatchObject({ current: null, missing: { bodyWeight: true } });
  });
  it("are worked out again with newer rules, which says since when", async () => {
    for (const days of [9, 6, 3]) await train(me, days, bench(60));
    const first = await getRanks(person(me));
    expect(first.rulesSince).toBeNull();
    await db().rankState.update({ where: { userId: me }, data: { version: RANKS_VERSION - 1, stamp: "older rules", result: {} } });
    expect(await getRanks(person(me))).toEqual({ ...first, rulesSince: today });
    expect((await getRanks(person(me))).rulesSince).toBe(today);
    expect((await stored())!.version).toBe(RANKS_VERSION);
  });
  it("can't be set by what a screen, the coach or a phone sends", async () => {
    for (const days of [9, 6, 3]) await train(me, days, bench(60));
    const real = await getRanks(person(me));
    const at = new Date().toISOString();
    const rank = { tier: "legendary", level: 8, label: "Legendary" };
    const response = await workoutOne.PUT(new Request("http://localhost", { method: "PUT", headers: { "x-owner": me }, body: JSON.stringify({ id: "sent", plannedKey: null, day: today, title: "x", location: "gym", status: "completed", notes: "", startedAt: at, finishedAt: at, editedAt: at, exercises: [], rank, ranks: rank, highest: rank }) }), { params: Promise.resolve({ id: "sent" }) });
    expect([200, 422]).toContain(response.status);
    expect((await getRanks(person(me))).groups).toEqual(real.groups);
    // Only the file that works them out writes them, and it can't be called as an action.
    const { readdirSync, readFileSync } = await import("node:fs");
    const files = readdirSync("src", { recursive: true, encoding: "utf8" }).map((file) => `src/${file.replaceAll("\\", "/")}`).filter((file) => /\.tsx?$/.test(file) && !file.startsWith("src/generated/"));
    expect(files.filter((file) => /rankState|rank_state/.test(readFileSync(file, "utf8")))).toEqual(["src/features/ranks/queries.ts"]);
    for (const file of files.filter((one) => one.startsWith("src/features/ranks/"))) expect(readFileSync(file, "utf8"), file).not.toMatch(/["']use server["']/);
  });
  it("show for an exercise, or say why not", async () => {
    for (const days of [9, 6, 3]) await train(me, days, bench(60));
    expect(await getExerciseRank(person(me), BENCH)).toMatchObject({ counts: true, groups: [{ group: "chest", current: { tier: expect.any(String) } }] });
    expect(await getExerciseRank(person(me), "burpee")).toMatchObject({ counts: false });
    const shared = await db().exercise.findUniqueOrThrow({ where: { id: BENCH } });
    const own = await db().exercise.create({ data: { ...shared, id: undefined, ownerId: other, name: `Mine ${randomUUID()}` } });
    expect(await getExerciseRank(person(me), own.id)).toBeNull();
    expect(await getExerciseRank(person(other), own.id)).toEqual({ counts: false, reason: "we can't compare an exercise you added yourself" });
  });
  it("stay quick with years of training", async () => {
    const at = (day: number) => new Date(Date.now() - day * 86_400_000);
    const days = Array.from({ length: 600 }, (_, index) => (599 - index) * 1.5 + 1);
    const moves = [BENCH, "barbell-back-squat", "barbell-row", "barbell-overhead-press", "barbell-curl", "deadlift"];
    const ids = days.map((_, index) => `${me}-${index}`);
    await db().workoutLog.createMany({ data: days.map((day, index) => ({ id: ids[index]!, userId: me, day: new Date(`${ago(Math.floor(day))}T00:00:00Z`), title: "x", location: "gym", status: "completed", startedAt: at(day), finishedAt: at(day), editedAt: at(day), checkedBy: 1, checkedEdit: at(day) })) });
    await db().exerciseLog.createMany({ data: ids.flatMap((workoutId) => moves.map((exerciseId, position) => ({ id: `${workoutId}-${position}`, workoutId, position, exerciseId, name: exerciseId, loadType: "weight", timed: false, perSide: false, targetSets: 4, low: 6, high: 10, restSec: 90, inReserve: 2 }))) });
    const sets = ids.flatMap((id, index) => moves.flatMap((_, position) => [0, 1, 2, 3].map((set) => ({ exerciseLogId: `${id}-${position}`, position: set, amount: 6 + (index % 5), loadKg: 30 + Math.floor(index / 30) * 2.5, doneAt: at(days[index]!) }))));
    for (let from = 0; from < sets.length; from += 5000) await db().setLog.createMany({ data: sets.slice(from, from + 5000) });
    const timed = async () => { const start = performance.now(); const ranks = await getRanks(person(me)); return { ranks, ms: performance.now() - start }; };
    const first = await timed();
    const again = await timed();
    console.log(`600 workouts, 14,400 sets: ${Math.round(first.ms)} ms to work out, ${Math.round(again.ms)} ms to read again`);
    expect(first.ranks.groups.chest.current).not.toBeNull();
    expect(again.ranks).toEqual(first.ranks);
    expect(first.ms).toBeLessThan(1000);
    expect(again.ms).toBeLessThan(500);
  });
});

describe("a pause", () => {
  const start = (from: number, to?: number, reason: "ill" | "injury" | "travel" = "ill") => pauseActions.startPause({ reason, from: ago(from), ...(to !== undefined && { to: ago(to) }) });
  it("keeps a rank that a break of the same length would lower", async () => {
    for (const days of [96, 93, 90]) await train(me, days, bench(70));
    const level = (await chest()).highest!.level;
    expect((await chest()).current!.level).toBeLessThan(level);
    expect(await start(85, 10)).toMatchObject({ ok: true });
    expect((await chest()).current!.level).toBe(level);
    expect((await getRanks(person(me))).pause).toBeNull();
    const [pause] = await getPauses(me, today);
    expect(await pauseActions.deletePause(pause!.id)).toMatchObject({ ok: true });
    expect((await chest()).current!.level).toBeLessThan(level);
  });
  it("asks for nothing more while it runs, and the next workout ends it", async () => {
    for (const days of [20, 17, 14]) await train(me, days, bench(60));
    await start(5);
    const ranks = await getRanks(person(me));
    expect(ranks).toMatchObject({ pause: { reason: "ill", from: ago(5), to: null }, groups: { chest: { nextStep: { kind: "rest" } } } });
    await train(me, 1, bench(40));
    expect((await getRanks(person(me))).pause).toBeNull();
    expect(await getPauses(me, today)).toMatchObject([{ to: ago(2) }]);
  });
  it("has sensible limits", async () => {
    const bad = [{ reason: "bored", from: today }, { reason: "ill", from: "2030-02-31" }, { reason: "ill", from: today, userId: other }, { reason: "ill", from: ago(91) }, { reason: "ill", from: addDays(today, 91) }, { reason: "ill", from: today, to: ago(1) }, { reason: "ill", from: today, to: addDays(today, 180) }];
    for (const value of bad) expect(await pauseActions.startPause(value as Parameters<typeof pauseActions.startPause>[0]), JSON.stringify(value)).toMatchObject({ ok: false });
    await train(me, 20, bench(60));
    // Someone who trained since has to say when the time off ended.
    expect(await start(25)).toMatchObject({ ok: false, note: expect.stringMatching(/last day off/) });
    expect(await start(25, 18)).toMatchObject({ ok: false, note: expect.stringMatching(/last day off/) });
    expect(await start(25, 22)).toMatchObject({ ok: true });
    expect(await start(10, 5)).toMatchObject({ ok: true });
    expect(await start(15)).toMatchObject({ ok: false, note: expect.stringMatching(/another pause after this one/) });
    expect(await start(5)).toMatchObject({ ok: false });
    // Two taps at once make one pause.
    const twice = await Promise.all([start(3), start(3)]);
    expect(twice.filter(({ ok }) => ok)).toHaveLength(1);
    expect(await getPauses(me, today)).toHaveLength(3);
  });
  it("with a last day still ends at the next workout, and past ones are listed and can be removed", async () => {
    await pauseActions.startPause({ reason: "travel", from: ago(6), to: addDays(today, 5) });
    expect((await getRanks(person(me))).pause).toMatchObject({ to: addDays(today, 5) });
    await train(me, 2, bench(40));
    const { pause, pauses } = await getRanks(person(me));
    expect(pause).toBeNull();
    expect(pauses).toMatchObject([{ reason: "travel", from: ago(6), to: ago(3), entered: today }]);
    expect(await pauseActions.endPause({ id: pauses[0]!.id, lastDay: ago(1) })).toMatchObject({ ok: false });
    expect(await pauseActions.deletePause(pauses[0]!.id)).toMatchObject({ ok: true });
    expect((await getRanks(person(me))).pauses).toEqual([]);
  });
  it("can be ended, and only by the person it belongs to", async () => {
    await start(5, undefined, "travel");
    const { id } = (await getPauses(me, today))[0]!;
    session.userId = other;
    expect(await pauseActions.endPause({ id })).toMatchObject({ ok: false });
    expect(await pauseActions.deletePause(id)).toMatchObject({ ok: false });
    expect(await getPauses(other, today)).toEqual([]);
    session.userId = me;
    expect(await pauseActions.endPause({ id, lastDay: addDays(today, 200) })).toMatchObject({ ok: false });
    expect(await pauseActions.endPause({ id })).toMatchObject({ ok: true });
    expect(await getPauses(me, today)).toMatchObject([{ to: ago(1) }]);
    expect(await pauseActions.startPause({ reason: "ill", from: today })).toMatchObject({ ok: true });
    await pauseActions.endPause({ id: (await getPauses(me, today))[0]!.id });
    expect(await getPauses(me, today)).toHaveLength(1);
  });
  it("is used by the streak", async () => {
    // Weeks with a workout, then about seven without, which ends a streak unless they were time off.
    for (const days of [70, 63, 56]) await train(me, days, bench(60));
    await train(me, 1, bench(60));
    const before = (await getWeek(me, today)).streak.current;
    await start(55, 2);
    // Added today, so for the streak it only reaches back two weeks.
    expect((await getWeek(me, today)).streak.current).toBe(before);
    await db().trainingPause.updateMany({ where: { userId: me }, data: { createdAt: new Date(Date.now() - 55 * 86_400_000) } });
    expect((await getWeek(me, today)).streak.current).toBe(before + 3);
  });
});

/** A plan with one workout on each of these days from today, all with the same exercise. */
async function plan(days: number[], exerciseId: string, more: { recovery?: number[]; low?: number; high?: number } = {}) {
  await db().plan.create({ data: { userId: me, versions: { create: { number: 1, reason: "test", engineVersion: 1, startsOn: new Date(`${ago(30)}T00:00:00Z`), weeks: 12, summary: {}, workouts: { create: days.map((day) => ({
    key: `${me}-${day}`, day: new Date(`${addDays(today, day)}T00:00:00Z`), week: 1, recovery: Boolean(more.recovery?.includes(day)), title: "x", groups: [], location: "gym", minutes: 45,
    exercises: { create: [{ position: 0, exerciseId, sets: 2, low: more.low ?? 8, high: more.high ?? 12, restSec: 60, inReserve: 2 }] },
  })) } } } } });
}

describe("the next step", () => {
  it("is the advice of the next planned workout, and follows what someone owns", async () => {
    await plan([1], BENCH);
    for (const days of [9, 6, 3]) await train(me, days, bench(60, 12));
    const advice = (await getSuggestions(me, `${me}-1`, today, "METRIC"))[BENCH]!.next;
    expect(advice.kind).toBe("load");
    const first = await chest();
    expect(nextStepText(first)).toContain(advice.reason);
    await db().userEquipment.createMany({ data: [{ userId: me, location: "gym", item: "barbell", kg: [60, 70] }] });
    const now = (await getSuggestions(me, `${me}-1`, today, "METRIC"))[BENCH]!.next;
    expect(now.reason).not.toBe(advice.reason);
    expect(nextStepText(await chest())).toContain(now.reason);
    await db().profile.update({ where: { userId: me }, data: { units: "IMPERIAL" } });
    expect(nextStepText(await chest())).toContain((await getSuggestions(me, `${me}-1`, today, "IMPERIAL"))[BENCH]!.next.reason);
  });
  it("can go below 20 kg of plates where the bar isn't counted, but not below an empty bar", async () => {
    const hard = [7, 6, 6].map((amount) => ({ amount, loadKg: 20, inReserve: 0 }));
    for (const days of [9, 6, 3]) await train(me, days, { "t-bar-row": hard, "landmine-press": hard, "barbell-row": hard });
    const ids = ["t-bar-row", "landmine-press", "barbell-row"];
    const cards = await loadCards(me, ids, { place: "gym", units: "METRIC", today, targets: new Map() });
    const [plates, landmine, bar] = ids.map((id) => cards.get(id)!.advice);
    for (const advice of [plates!, landmine!]) {
      expect(advice).toMatchObject({ kind: "less", ready: null });
      expect(advice.sets[0]!.loadKg).toBeLessThan(20);
    }
    expect(bar!.sets[0]!.loadKg).toBe(20);
  });
  it("asks for nothing after a hard workout, which ranks alone wouldn't show", async () => {
    await plan([1], BENCH);
    for (const days of [9, 6]) await train(me, days, bench(60));
    await train(me, 3, { [BENCH]: [{ amount: 8, loadKg: 60, inReserve: 0 }, { amount: 8, loadKg: 60, inReserve: 0 }] });
    expect((await chest()).nextStep).toMatchObject({ kind: "steady", reason: expect.stringMatching(/nothing left/) });
  });
  it("rests from the first day of a recovery week, also before its first workout", async () => {
    for (const days of [20, 17, 14]) await train(me, days, bench(60));
    // The next day in this week, or today when it is Sunday.
    const last = 7 - weekdayOf(today);
    await plan([last], BENCH, { recovery: [last] });
    expect((await chest()).nextStep).toEqual({ kind: "rest" });
    await db().plannedWorkout.updateMany({ where: { key: `${me}-${last}` }, data: { recovery: false } });
    expect((await chest()).nextStep.kind).not.toBe("rest");
  });
});

it("doesn't take the export or a page down when ranks fail", async () => {
  for (const days of [9, 6, 3]) await train(me, days, bench(60));
  await getRanks(person(me));
  const silent = vi.spyOn(console, "error").mockImplementation(() => {});
  const broken = vi.spyOn(db().measurement, "findMany").mockRejectedValue(new Error("made to fail"));
  try {
    expect(await ranksOrNull(person(me))).toBeNull();
    expect(await getRankUps(person(me), "any")).toEqual([]);
    expect(await getExerciseRank(person(me), BENCH)).toBeNull();
    const response = await exportData();
    expect(response.status).toBe(200);
    expect(JSON.parse(await response.text()).workouts).toHaveLength(3);
  } finally {
    broken.mockRestore();
    silent.mockRestore();
  }
});

it("is all in the export, and gone with the account", async () => {
  for (const days of [9, 6, 3]) await train(me, days, bench(60));
  await pauseActions.startPause({ reason: "travel", from: ago(2) });
  const text = await (await exportData()).text();
  const data = JSON.parse(text);
  expect(data.pauses).toMatchObject([{ reason: "travel" }]);
  expect(data.ranks.result.groups.chest.current.label).toBe((await chest()).current!.label);
  expect(text).not.toContain("\"userId\"");
  expect(text).not.toContain("\"stamp\"");
  await db().user.delete({ where: { id: me } });
  expect(await stored()).toBeNull();
  expect(await db().trainingPause.count({ where: { userId: me } })).toBe(0);
});
