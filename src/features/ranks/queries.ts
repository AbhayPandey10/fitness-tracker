import "server-only";
import { createHash } from "node:crypto";
import { cache } from "react";
import { EQUIPMENT_IDS, MUSCLE_GROUPS, MUSCLES, type Muscle } from "@/features/exercises/catalog";
import { tierIndex } from "@/features/exercises/difficulty";
import { getPauses } from "@/features/pause/queries";
import { isPaused, pausedSpans, pauseOn, type Pause } from "@/features/pause/pause";
import { loadPlanInput } from "@/features/plan/context";
import { isAllowed, LEVEL_CAP } from "@/features/plan/engine";
import type { LibraryExercise, Place, PlanInput } from "@/features/plan/types";
import { findOffer } from "@/features/progress/offers";
import { asDate, asDay, declinedOffers, ensureChecked } from "@/features/progress/server";
import { bodyOf } from "@/features/progress/trend";
import { counts } from "@/features/progress/typos";
import { loadCards } from "@/features/workout/server";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayIn, weekOf, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import type { Units } from "@/lib/units";
import * as config from "./config";
import { calculateRanks, notRatedReason } from "./ranks";
import { rankOf } from "./strength";
import type { Advised, ExerciseRank, RankInput, RankLog, Ranks, RankUp } from "./types";

/**
 * Ranks for a person, always worked out on the server from everything they logged, never from anything sent by a screen or the coach.
 * The result is stored with a fingerprint of all it was worked out from. Each read compares it, so a workout saved, edited or deleted, an answer
 * about a typing mistake, a weigh-in, a pause, the setup, new rules and a new day are all noticed without any of them having to say so,
 * and saving a workout stays as fast as it was.
 */

const { RANKS_VERSION, RATINGS } = config;
/** Changes with any number in the config, also when someone forgets to raise the version. */
const RULES_HASH = createHash("sha256").update(JSON.stringify(config)).digest("base64url");

type Person = { id: string; profile: { timeZone: string } };
export type RankOverview = Ranks & { rulesSince: Day | null; /** Running today */ pause: Pause | null; /** Newest first */ pauses: Pause[] };

/** What an exercise's next workout asks for, or its last one did when it isn't in the plan any more */
type Ask = { exerciseId: string; place: Place; sets: number; low: number; high: number; inReserve: number; /** In the same workout */ beside: string[] };
type Row = Omit<Ask, "beside"> & { id: string; day: string; name: string; plannedSets: number | null; startedAt: Date; amounts: number[]; loads: (number | null)[]; reserves: (number | null)[]; doubts: (string | null)[]; confirmed: boolean[] };
/** Finished workouts, with one row for each exercise. Few large rows are much faster to read than many small ones. */
const loadRows = (userId: string) => db().$queryRaw<Row[]>`
  SELECT w.id, to_char(w.day, 'YYYY-MM-DD') AS day, w.location AS place, w."startedAt", e."exerciseId", e.name, e."targetSets" AS sets, e."plannedSets", e.low, e.high, e."inReserve",
    array_agg(s.amount ORDER BY s.position) AS amounts, array_agg(s."loadKg" ORDER BY s.position) AS loads, array_agg(s."inReserve" ORDER BY s.position) AS reserves,
    array_agg(s.doubt ORDER BY s.position) AS doubts, array_agg(s.confirmed ORDER BY s.position) AS confirmed
  FROM workout_log w JOIN exercise_log e ON e."workoutId" = w.id JOIN set_log s ON s."exerciseLogId" = e.id
  WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial')
  GROUP BY w.id, e.id ORDER BY w.day, w.id, e.position`;
function toLogs(rows: readonly Row[]): RankLog[] {
  const logs = new Map<string, RankLog>();
  for (const { id, day, exerciseId, name, amounts, loads, doubts, confirmed } of rows) {
    const log = logs.get(id) ?? { id, day, exercises: [] };
    logs.set(id, log);
    log.exercises.push({ exerciseId, name, sets: amounts.map((amount, at) => ({ amount, loadKg: loads[at]!, ...(amount > 0 && !counts({ amount, loadKg: loads[at]!, doubt: doubts[at], confirmed: confirmed[at] }) && { typo: true }) })) });
  }
  return [...logs.values()];
}

/** This week's planned workouts and the ones after it that are still to come. */
async function loadAhead(userId: string, today: Day) {
  const version = await db().planVersion.findFirst({
    where: { plan: { userId } }, orderBy: { number: "desc" },
    select: { workouts: { where: { day: { gte: asDate(weekOf(today)[0]!) } }, orderBy: { day: "asc" }, take: 30, select: { key: true, day: true, recovery: true, location: true, exercises: { orderBy: { position: "asc" }, select: { exerciseId: true, sets: true, low: true, high: true, inReserve: true } } } } },
  });
  const workouts = (version?.workouts ?? []).map((workout) => ({ ...workout, day: asDay(workout.day) }));
  const logged = await db().workoutLog.findMany({ where: { userId, plannedKey: { in: workouts.map(({ key }) => key) } }, select: { plannedKey: true } });
  const done = new Set(logged.map(({ plannedKey }) => plannedKey));
  // A recovery week is one from its first day, also before its first workout.
  const week = workouts.filter(({ day }) => day <= weekOf(today)[6]!);
  const now = week.findLast(({ day }) => day <= today) ?? week[0];
  return { recovery: now?.recovery ?? false, upcoming: workouts.filter(({ key, day }) => day >= today && !done.has(key)) };
}

const ASK_DAYS = 365;
/** Each exercise the person did in the last year, as they will meet it next. Planned ones first, in order, then the newest. */
function asksFor(rows: readonly Row[], upcoming: Awaited<ReturnType<typeof loadAhead>>["upcoming"], today: Day): Ask[] {
  const did = new Map<string, Row>();
  for (const row of rows) if (RATINGS[row.exerciseId] && row.day >= addDays(today, -ASK_DAYS) && row.day <= today) { did.delete(row.exerciseId); did.set(row.exerciseId, row); }
  const asks = new Map<string, Ask>();
  for (const { location, exercises } of upcoming) for (const item of exercises) if (did.has(item.exerciseId) && !asks.has(item.exerciseId)) asks.set(item.exerciseId, { ...item, place: location as Place, beside: exercises.map(({ exerciseId }) => exerciseId) });
  // Only a planned recovery week asks for more in reserve than this.
  for (const { exerciseId, place, sets, low, high, inReserve } of [...did.values()].reverse()) if (!asks.has(exerciseId)) asks.set(exerciseId, { exerciseId, place, sets, low, high, inReserve: Math.min(inReserve, 3), beside: [] });
  return [...asks.values()];
}

/** The progression's own advice, the same that the workout shows. */
async function loadAdvice(userId: string, today: Day, units: Units, asks: readonly Ask[], library: readonly LibraryExercise[], input: PlanInput | null, declined: ReadonlySet<string>): Promise<Advised[]> {
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  const found = new Map<string, Advised>();
  await Promise.all((["home", "gym"] as const).map(async (place) => {
    const here = asks.filter((ask) => ask.place === place);
    if (!here.length) return;
    const cards = await loadCards(userId, here.map(({ exerciseId }) => exerciseId), { place, units, today, targets: new Map(here.map(({ exerciseId, sets, low, high, inReserve }) => [exerciseId, { sets, low, high, inReserve }])) });
    for (const { exerciseId, beside } of here) {
      const advice = cards.get(exerciseId)?.advice;
      const from = byId.get(exerciseId);
      if (!advice || !from) continue;
      const offer = advice.ready === "harder" && input ? findOffer("harder", from, library, { input, place, exclude: new Set(beside), declined }) : null;
      found.set(exerciseId, { exerciseId, kind: advice.kind, reason: advice.reason, sets: advice.sets, offer: offer && { exerciseId: offer.to, name: offer.toName } });
    }
  }));
  return asks.flatMap(({ exerciseId }) => found.get(exerciseId) ?? []);
}

async function loadInput(userId: string, today: Day) {
  const [rows, profile, weighed, pauses, { recovery, upcoming }, plan, equipment, declined, all] = await Promise.all([
    loadRows(userId), db().profile.findUnique({ where: { userId }, select: { sex: true, bornOn: true, units: true } }),
    db().measurement.findMany({ where: { userId, weightKg: { not: null } }, orderBy: { day: "asc" }, select: { id: true, day: true, weightKg: true } }),
    getPauses(userId, today), loadAhead(userId, today), loadPlanInput(db(), userId, today),
    db().userEquipment.findMany({ where: { userId }, orderBy: [{ location: "asc" }, { item: "asc" }] }), declinedOffers(userId),
    db().exercise.findMany({ where: { OR: [{ ownerId: null }, { ownerId: userId }] }, orderBy: { id: "asc" }, omit: { instructions: true, mistakes: true, aliases: true, createdAt: true, updatedAt: true } }),
  ]);
  // The database keeps these lists as text. They were checked against the fixed lists before they were saved.
  const library = all as unknown as (LibraryExercise & { archivedAt: Date | null })[];
  const current = library.filter(({ archivedAt }) => !archivedAt);
  const everything = new Set<string>(EQUIPMENT_IDS);
  const cap = plan && LEVEL_CAP[plan.experience] - (plan.age >= 60 ? 1 : 0);
  const logs = toLogs(rows);
  const spans = pausedSpans(pauses, logs.map(({ day }) => day), today);
  const entries = weighed.map(({ id, day, weightKg }) => ({ id, day: asDay(day), weightKg, waistCm: null, bodyFatPct: null }));
  const units: Units = profile?.units ?? "METRIC";
  const asks = asksFor(rows, upcoming, today);
  const input: RankInput = {
    today, logs, sex: profile?.sex ?? null, age: profile?.bornOn ? ageOn(asDay(profile.bornOn), today) : null,
    weights: bodyOf(entries, today).entries.filter(({ odd }) => !odd).map(({ day, weightKg }) => ({ day, kg: weightKg! })),
    exercises: library.map(({ id, name, primary, secondary, timed, easierId, loadType, staple }) => ({ id, name, primary, secondary, timed, easierId, loadType, staple })),
    pauses: spans, resting: recovery || isPaused(spans, today),
    ...(plan && {
      unsafe: new Set(library.filter((item) => !isAllowed(item, plan, everything)).map(({ id }) => id)),
      reachable: new Set(current.filter((item) => tierIndex(item.tier) <= cap! && [plan.equipment.home, plan.equipment.gym].some((have) => isAllowed(item, plan, new Set(have)))).map(({ id }) => id)),
    }),
  };
  // Everything the ranks and the advice are worked out from. New advice rules take effect the next day at the latest, because the day is part of it.
  const stamp = createHash("sha256").update(JSON.stringify([RULES_HASH, today, units, rows, profile, entries, spans, recovery, asks, plan, equipment, [...declined].sort(), all])).digest("base64url");
  return { input, stamp, pauses, advise: () => loadAdvice(userId, today, units, asks, current, plan, declined) };
}
const ageOn = (born: Day, today: Day) => Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);

const load = cache(async (userId: string, today: Day): Promise<RankOverview> => {
  await ensureChecked(userId);
  const [{ input, stamp, pauses, advise }, old] = await Promise.all([loadInput(userId, today), db().rankState.findUnique({ where: { userId } })]);
  const since = old?.rulesSince ? asDay(old.rulesSince) : null;
  const now = { pauses, pause: pauseOn(pauses, today) };
  if (old?.stamp === stamp) return { ...(old.result as unknown as Ranks), rulesSince: since, ...now };
  const ranks = calculateRanks({ ...input, advice: input.resting ? [] : await advise() });
  const rulesSince = old && old.version !== RANKS_VERSION ? today : since;
  const row = { version: RANKS_VERSION, stamp, rulesSince: rulesSince && asDate(rulesSince), result: ranks as unknown as Prisma.InputJsonValue };
  // Two reads at once may store in either order. The fingerprint shows an outdated one on the next read.
  await db().rankState.upsert({ where: { userId }, create: { userId, ...row }, update: row });
  return { ...ranks, rulesSince, ...now };
});

/** Every muscle group's rank, highest rank, reasons and history. */
export const getRanks = async (user: Person) => load(user.id, dayIn(user.profile.timeZone));

/** The same, or null if it fails. Ranks are an extra, so a page, the finish screen and the export must work without them. */
export async function ranksOrNull(user: Person): Promise<RankOverview | null> {
  try {
    return await getRanks(user);
  } catch (error) {
    console.error("Ranks failed", error);
    return null;
  }
}

/** Ranks this workout raised, for the screen after it. Only the person's own logs are in their ranks, so any other id finds nothing. */
export async function getRankUps(user: Person, workoutId: string): Promise<RankUp[]> {
  const ranks = await ranksOrNull(user);
  if (!ranks) return [];
  const { groups } = ranks;
  return MUSCLE_GROUPS.flatMap((group) => {
    const { history } = groups[group];
    return history.flatMap((change, at) => (change.logId === workoutId && change.up ? [{ group, from: history[at - 1]?.label ?? null, to: rankOf(change.level) }] : []));
  });
}

/** The ranks an exercise counts towards, or null when it isn't theirs to see or ranks fail. */
export async function getExerciseRank(user: Person, exerciseId: string): Promise<ExerciseRank | null> {
  const exercise = await db().exercise.findFirst({ where: { id: exerciseId, OR: [{ ownerId: null }, { ownerId: user.id }] }, select: { primary: true } });
  if (!exercise) return null;
  const rating = RATINGS[exerciseId];
  if (!rating) return { counts: false, reason: notRatedReason(exerciseId) };
  const ranks = await ranksOrNull(user);
  if (!ranks) return null;
  const { groups } = ranks;
  const main = new Set(exercise.primary.map((muscle) => MUSCLES[muscle as Muscle].group));
  return { counts: true, groups: MUSCLE_GROUPS.filter((group) => main.has(group) && rating.of[group]).map((group) => groups[group]) };
}
