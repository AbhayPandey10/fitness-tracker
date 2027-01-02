import "server-only";
import { cache } from "react";
import type { LoadType, Pattern } from "@/features/exercises/catalog";
import type { Prisma } from "@/generated/prisma/client";
import type { Day } from "@/lib/days";
import { db } from "@/lib/db";
import { offerKey } from "./offers";
import type { Past } from "./progression";
import { checkSet, growingUsual, TYPO_RULES, usualWith } from "./typos";
import { unloggedOf } from "./unlogged";
import type { Best, Usual } from "./types";

/** Reading logs for suggestions, records and checks. Every query is limited to one person. */

type Tx = Prisma.TransactionClient;
export const asDate = (day: Day) => new Date(`${day}T00:00:00Z`);
export const asDay = (date: Date): Day => date.toISOString().slice(0, 10);
export const FINISHED = ["completed", "partial"];
/** Sets that count: no typing mistake suspected, or the person said the numbers are right. Use this in every query that compares performance. */
export const COUNTED = { amount: { gt: 0 }, OR: [{ doubt: null }, { confirmed: true }] } satisfies Prisma.SetLogWhereInput;
/** Enough to see two hard workouts, a recovery week and a break. */
const PASTS = 8;
/** "Not now" holds for this long. */
const DECLINED_DAYS = 28;
/** Workouts checked at once. Older ones follow on the next visit. */
const BATCH = 400;

/** The newest weight on or before a day, or the first one after it. */
export async function bodyWeight(tx: Tx, userId: string, day: Day) {
  const where = { userId, weightKg: { not: null } };
  const row = (await tx.measurement.findFirst({ where: { ...where, day: { lte: asDate(day) } }, orderBy: { day: "desc" }, select: { weightKg: true } }))
    ?? (await tx.measurement.findFirst({ where, orderBy: { day: "asc" }, select: { weightKg: true } }));
  return row?.weightKg ?? null;
}

/** What is usual for each exercise, from finished workouts that started before a moment. */
export async function loadUsuals(tx: Tx, userId: string, ids: string[], before = new Date()): Promise<Map<string, Usual>> {
  if (!ids.length) return new Map();
  const rows = await tx.$queryRaw<(Usual & { exerciseId: string })[]>`
    SELECT e."exerciseId", count(*)::int AS "sets", percentile_disc(0.5) WITHIN GROUP (ORDER BY s."loadKg") AS "loadKg",
      min(s."loadKg") AS "leastLoadKg", max(s."loadKg") AS "mostLoadKg", max(s.amount) AS "mostAmount"
    FROM set_log s JOIN exercise_log e ON e.id = s."exerciseLogId" JOIN workout_log w ON w.id = e."workoutId"
    WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial') AND w."startedAt" < ${before} AND e."exerciseId" = ANY(${ids}) AND s.amount > 0 AND (s.doubt IS NULL OR s.confirmed)
    GROUP BY e."exerciseId"`;
  return new Map(rows.map(({ exerciseId, ...usual }) => [exerciseId, usual]));
}

const withSets = { exercises: { orderBy: { position: "asc" as const }, include: { exercise: { select: { pattern: true } }, sets: { orderBy: { position: "asc" as const } } } } };
/** Not checked yet, checked with older rules, or changed since by a version of the app that doesn't check. */
const unchecked = () => [{ checkedBy: null }, { checkedBy: { not: TYPO_RULES } }, { checkedEdit: null }, { editedAt: { gt: db().workoutLog.fields.checkedEdit } }] satisfies Prisma.WorkoutLogWhereInput[];

/** Marks sets that look mistyped, each compared with everything from before its own workout. Takes workouts oldest first, and reads the history once. */
async function checkSets(tx: Tx, userId: string, workouts: Prisma.WorkoutLogGetPayload<{ include: typeof withSets }>[], only?: string) {
  if (!workouts.length) return;
  const bodyKg = await bodyWeight(tx, userId, asDay(workouts.at(-1)!.day));
  const ids = only ? [only] : [...new Set(workouts.flatMap((workout) => workout.exercises.map((item) => item.exerciseId)))];
  const earlier = await tx.$queryRaw<{ id: string; exerciseId: string; startedAt: Date; amount: number; loadKg: number | null; doubt: string | null; confirmed: boolean }[]>`
    SELECT s.id, e."exerciseId", w."startedAt", s.amount, s."loadKg", s.doubt, s.confirmed
    FROM set_log s JOIN exercise_log e ON e.id = s."exerciseLogId" JOIN workout_log w ON w.id = e."workoutId"
    WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial') AND w."startedAt" < ${workouts.at(-1)!.startedAt} AND e."exerciseId" = ANY(${ids})
    ORDER BY w."startedAt"`;
  const known = new Map(ids.map((id) => [id, growingUsual()]));
  /** What was found just now, which the history read above doesn't have yet */
  const fresh = new Map<string, string | null>();
  let next = 0;
  for (const workout of workouts) {
    for (; next < earlier.length && earlier[next]!.startedAt < workout.startedAt; next++) {
      const set = earlier[next]!;
      known.get(set.exerciseId)!.add(fresh.has(set.id) ? { ...set, doubt: fresh.get(set.id) } : set);
    }
    const usuals = new Map(ids.map((id) => [id, known.get(id)!.now()]));
    for (const { exerciseId, name, loadType, timed, high, exercise, sets } of workout.exercises) for (const set of only && exerciseId !== only ? [] : sets) {
      const usual = usuals.get(exerciseId) ?? null;
      const found = set.confirmed ? null : checkSet(set, { loadType: loadType as LoadType, name, timed, high, pattern: exercise.pattern as Pattern, usual, bodyKg, unlogged: unloggedOf({ exerciseId, name, loadType: loadType as LoadType }) });
      if ((found?.field ?? null) !== set.doubt || (found?.guess ?? null) !== set.guess) await tx.setLog.updateMany({ where: { id: set.id }, data: { doubt: found?.field ?? null, guess: found?.guess ?? null } });
      fresh.set(set.id, found?.field ?? null);
      usuals.set(exerciseId, usualWith(usual, [{ ...set, doubt: found?.field ?? null }]));
    }
  }
}

/** Checks the workouts that need it, oldest first. */
export async function checkWorkouts(tx: Tx, userId: string, only: Prisma.WorkoutLogWhereInput = {}) {
  const workouts = await tx.workoutLog.findMany({ where: { ...only, userId, OR: unchecked() }, orderBy: { startedAt: "asc" }, take: BATCH, include: withSets });
  if (!workouts.length) return;
  await checkSets(tx, userId, workouts);
  // The edit that was checked, not the newest one, in case it changed meanwhile.
  await tx.$executeRaw`
    UPDATE workout_log w SET "checkedBy" = ${TYPO_RULES}, "checkedEdit" = c.edited
    FROM unnest(${workouts.map(({ id }) => id)}::text[], ${workouts.map(({ editedAt }) => editedAt.toISOString())}::timestamptz[]) AS c(id, edited)
    WHERE w.id = c.id AND w."userId" = ${userId}`;
}

/** After an answer, the questions still open about that exercise may have settled too. Nothing else is questioned again. */
export async function recheckDoubts(tx: Tx, userId: string, exerciseId: string) {
  const open = { exercises: { some: { exerciseId, sets: { some: { doubt: { not: null }, confirmed: false } } } } };
  const workouts = await tx.workoutLog.findMany({ where: { ...open, userId }, orderBy: { startedAt: "asc" }, take: BATCH, include: withSets });
  await checkSets(tx, userId, workouts, exerciseId);
}

/** Checks workouts from before this existed. After that there is nothing to do, so it costs one small query a page. */
export const ensureChecked = cache(async (userId: string) => {
  const waiting = { userId, OR: unchecked() };
  for (let round = 0; round < 10 && (await db().workoutLog.findFirst({ where: waiting, select: { id: true } })); round++) await db().$transaction((tx) => checkWorkouts(tx, userId), { timeout: 30_000 });
});

/** The newest workouts with each exercise in each place, newest first. */
export async function loadPasts(userId: string, ids: string[]): Promise<Map<string, Past[]>> {
  const out = new Map<string, Past[]>();
  if (!ids.length) return out;
  const newest = await db().$queryRaw<{ id: string }[]>`
    SELECT id FROM (
      SELECT e.id, row_number() OVER (PARTITION BY e."exerciseId", w.location ORDER BY w.day DESC, w."startedAt" DESC, e.position DESC) AS place
      FROM exercise_log e JOIN workout_log w ON w.id = e."workoutId"
      WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial') AND e."exerciseId" = ANY(${ids}) AND EXISTS (SELECT 1 FROM set_log s WHERE s."exerciseLogId" = e.id)
    ) ranked WHERE place <= ${PASTS}`;
  const rows = await db().exerciseLog.findMany({
    where: { id: { in: newest.map(({ id }) => id) } }, orderBy: [{ workout: { day: "desc" } }, { workout: { startedAt: "desc" } }, { position: "desc" }],
    include: { workout: { select: { day: true, location: true } }, sets: { orderBy: { position: "asc" }, select: { amount: true, loadKg: true, inReserve: true, doubt: true, confirmed: true } } },
  });
  for (const { exerciseId, workout, targetSets, plannedSets, low, high, inReserve, sets } of rows) out.set(exerciseId, [...(out.get(exerciseId) ?? []), { day: asDay(workout.day), place: workout.location, targetSets, plannedSets, low, high, inReserve, sets }]);
  return out;
}

/** The most done with each load, from finished workouts, or only those that started before one of them. */
export async function loadBests(userId: string, ids: string[], before = new Date(8.64e15)): Promise<Map<string, Best[]>> {
  const out = new Map<string, Best[]>();
  if (!ids.length) return out;
  const until = new Date(Math.min(before.getTime(), Date.now() + 86_400_000));
  const rows = await db().$queryRaw<(Best & { exerciseId: string })[]>`
    SELECT e."exerciseId", s."loadKg", max(s.amount) AS "most", max(s.amount) FILTER (WHERE s.amount <= 12) AS "upTo12"
    FROM set_log s JOIN exercise_log e ON e.id = s."exerciseLogId" JOIN workout_log w ON w.id = e."workoutId"
    WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial') AND w."startedAt" < ${until} AND e."exerciseId" = ANY(${ids}) AND s.amount > 0 AND (s.doubt IS NULL OR s.confirmed)
    GROUP BY e."exerciseId", s."loadKg"`;
  for (const { exerciseId, ...best } of rows) out.set(exerciseId, [...(out.get(exerciseId) ?? []), best]);
  return out;
}

/** The newest days with a finished workout, newest first. Enough to see breaks between the workouts that suggestions read. */
export async function trainedDays(userId: string): Promise<Day[]> {
  const rows = await db().workoutLog.findMany({ where: { userId, status: { in: FINISHED } }, orderBy: { day: "desc" }, distinct: ["day"], take: 400, select: { day: true } });
  return rows.map(({ day }) => asDay(day));
}

export async function declinedOffers(userId: string): Promise<Set<string>> {
  const rows = await db().offerAnswer.findMany({ where: { userId, declinedAt: { gt: new Date(Date.now() - DECLINED_DAYS * 86_400_000) } } });
  return new Set(rows.map(({ fromId, toId }) => offerKey(fromId, toId)));
}

