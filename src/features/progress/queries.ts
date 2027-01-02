import "server-only";
import type { LoadType } from "@/features/exercises/catalog";
import { streakSpans } from "@/features/pause/pause";
import { loadPauses } from "@/features/pause/queries";
import { loadPlanInput } from "@/features/plan/context";
import { loadLibrary } from "@/features/plan/save";
import type { Place } from "@/features/plan/types";
import { loadCards } from "@/features/workout/server";
import type { Status } from "@/features/workout/types";
import { addDays, weekOf, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import type { Units } from "@/lib/units";
import { entriesBetween, isFinished, monthRange, type LoggedDay, type PlannedDay } from "./calendar";
import { harderBy, isHelp } from "./load";
import { findOffer } from "./offers";
import { MAX_REPS, newRecords, oneRepMax, topOf } from "./records";
import { asDate, asDay, COUNTED, declinedOffers, ensureChecked, FINISHED, loadBests } from "./server";
import { streakOf } from "./streak";
import { bodyOf } from "./trend";
import { counts } from "./typos";
import { setsByWeek } from "./volume";
import type { Best, Body, DatedRecord, ExerciseHistory, HistoryPoint, Measure, Month, Numbers, Offer, PersonalRecord, ProgressWeek, SetCheck, Suggestion, WeekSets } from "./types";

export { getPhotos } from "./photos";

/** More than ten years of training four times a week. */
const MOST_LOGS = 2500;
const MOST_SESSIONS = 200;
const MOST_ENTRIES = 2000;

async function plannedDays(userId: string) {
  const version = await db().planVersion.findFirst({
    where: { plan: { userId } }, orderBy: { number: "desc" },
    select: { workouts: { orderBy: { day: "asc" }, select: { key: true, day: true, title: true, recovery: true, location: true, exercises: { orderBy: { position: "asc" }, select: { exerciseId: true, sets: true, low: true, high: true, inReserve: true } } } } },
  });
  return (version?.workouts ?? []).map((workout) => ({ ...workout, day: asDay(workout.day) }));
}
async function loggedDays(userId: string): Promise<LoggedDay[]> {
  const rows = await db().workoutLog.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take: MOST_LOGS, select: { id: true, plannedKey: true, day: true, title: true, status: true } });
  return rows.map(({ id, plannedKey, day, title, status }) => ({ id, key: plannedKey, day: asDay(day), title, status: status as Status }));
}

async function weeklySets(userId: string, planned: Awaited<ReturnType<typeof plannedDays>>, today: Day, weeks: number) {
  const start = addDays(weekOf(today)[0]!, -7 * (weeks - 1));
  const end = addDays(weekOf(today)[0]!, 7);
  // A set with a number in doubt was still done, so it counts here.
  const logs = await db().workoutLog.findMany({
    where: { userId, status: { not: "skipped" }, day: { gte: asDate(start), lt: asDate(end) } },
    select: { day: true, exercises: { select: { exerciseId: true, _count: { select: { sets: { where: { amount: { gt: 0 } } } } } } } },
  });
  const done = logs.map((log) => ({ day: asDay(log.day), exercises: log.exercises.map((item) => ({ exerciseId: item.exerciseId, sets: item._count.sets })) }));
  const near = planned.filter(({ day }) => day >= start && day < end);
  const ids = [...new Set([...near, ...done].flatMap((workout) => workout.exercises.map((item) => item.exerciseId)))];
  const library = (await loadLibrary(db(), userId, ids)).filter((exercise) => ids.includes(exercise.id));
  return setsByWeek(near, done, new Map(library.map((exercise) => [exercise.id, exercise])), today, weeks);
}

/** This week at a glance: its workouts, sets against the plan, and weeks in a row. */
export async function getWeek(userId: string, today: Day): Promise<ProgressWeek> {
  const [planned, logs, pauses] = await Promise.all([plannedDays(userId), loggedDays(userId), loadPauses(db(), userId)]);
  const off = streakSpans(pauses, logs.filter(({ status }) => isFinished(status)).map(({ day }) => day), today);
  const days = weekOf(today);
  const [sets] = await weeklySets(userId, planned, today, 1);
  return { workouts: entriesBetween(planned, logs, days[0]!, days[6]!, today), sets: sets!, streak: streakOf(planned, logs, today, off) };
}

/** Oldest week first, the current one last. */
export async function getWeeklySets(userId: string, today: Day, weeks = 8): Promise<WeekSets[]> {
  return weeklySets(userId, await plannedDays(userId), today, Math.min(26, Math.max(1, Math.round(weeks))));
}

/** One month, such as "2030-01". Days without an entry are rest days. */
export async function getMonth(userId: string, month: string, today: Day): Promise<Month> {
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : today.slice(0, 7);
  const [from, to] = monthRange(valid);
  const planned: PlannedDay[] = await plannedDays(userId);
  const near = planned.filter(({ day }) => day >= from && day <= to).map(({ key }) => key);
  const rows = await db().workoutLog.findMany({
    where: { userId, OR: [{ day: { gte: asDate(from), lte: asDate(to) } }, { plannedKey: { in: near } }] }, take: 400, orderBy: { startedAt: "desc" },
    select: { id: true, plannedKey: true, day: true, title: true, status: true },
  });
  const logs = rows.map(({ id, plannedKey, day, title, status }) => ({ id, key: plannedKey, day: asDay(day), title, status: status as Status }));
  return { month: valid, entries: entriesBetween(planned, logs, from, to, today) };
}

type Row = { exerciseId: string; loadKg: number | null; amount: number; day: Date; startedAt: Date; workoutId: string };
type Dated = { record: DatedRecord; started: Date; since: Date };
/** The best of each kind for each exercise, with the day it was first reached. */
async function datedBests(userId: string, exerciseId?: string): Promise<Dated[]> {
  const ids = exerciseId ? [exerciseId] : (await db().exerciseLog.findMany({ where: { workout: { userId, status: { in: FINISHED } }, sets: { some: COUNTED } }, distinct: ["exerciseId"], select: { exerciseId: true } })).map((item) => item.exerciseId);
  if (!ids.length) return [];
  const [rows, names] = await Promise.all([
    db().$queryRaw<Row[]>`
      SELECT DISTINCT ON (e."exerciseId", s."loadKg", s.amount) e."exerciseId", s."loadKg", s.amount, w.day, w."startedAt", w.id AS "workoutId"
      FROM set_log s JOIN exercise_log e ON e.id = s."exerciseLogId" JOIN workout_log w ON w.id = e."workoutId"
      WHERE w."userId" = ${userId} AND w.status IN ('completed', 'partial') AND e."exerciseId" = ANY(${ids}) AND s.amount > 0 AND (s.doubt IS NULL OR s.confirmed)
      ORDER BY e."exerciseId", s."loadKg", s.amount, w."startedAt"`,
    db().exercise.findMany({ where: { id: { in: ids }, OR: [{ ownerId: null }, { ownerId: userId }] }, select: { id: true, name: true, loadType: true, timed: true, perSide: true } }),
  ]);
  return names.flatMap(({ id, ...row }) => {
    const exercise = { ...row, loadType: row.loadType as LoadType };
    const own = rows.filter((item) => item.exerciseId === id);
    if (!own.length) return [];
    const since = new Date(Math.min(...own.map((item) => item.startedAt.getTime())));
    const bests = own.map(({ loadKg, amount }): Best => ({ loadKg, most: amount, upTo12: amount <= MAX_REPS ? amount : null }));
    const merged = [...new Set(bests.map((best) => best.loadKg))].map((loadKg): Best => {
      const same = bests.filter((best) => best.loadKg === loadKg);
      return { loadKg, most: Math.max(...same.map((best) => best.most)), upTo12: Math.max(0, ...same.map((best) => best.upTo12 ?? 0)) || null };
    });
    const tops = topOf(merged, exercise);
    const heaviest = tops.find((top) => top.kind === "weight");
    // The heaviest set already says how many reps it had.
    return tops.filter((top) => !(heaviest && (top.kind === "reps" || top.kind === "hold"))).map(({ kind, value, set }): Dated => {
      const first = own.find((item) => item.loadKg === set.loadKg && item.amount === set.amount)!;
      return { started: first.startedAt, since, record: { exerciseId: id, name: exercise.name, kind, value, before: null, set, help: isHelp(exercise), perSide: exercise.perSide, day: asDay(first.day), workoutId: first.workoutId } };
    });
  });
}

/** The newest personal records. What was done the first time is a starting point, so it isn't listed until it is beaten. */
export async function getRecords(userId: string, take = 12): Promise<DatedRecord[]> {
  await ensureChecked(userId);
  const all = await datedBests(userId);
  return all.filter(({ started, since }) => started > since).sort((a, b) => b.started.getTime() - a.started.getTime() || a.record.name.localeCompare(b.record.name)).slice(0, take).map(({ record }) => record);
}

type Done = Numbers & { doubt: string | null; confirmed: boolean };
const hardestFirst = (help: boolean) => (a: Numbers, b: Numbers) => harderBy(b.loadKg, a.loadKg, help) || b.amount - a.amount;
function pointOf(sets: Done[], measure: Measure, help: boolean): { value: number; best: Numbers } | null {
  const used = sets.filter(counts).map(({ amount, loadKg }) => ({ amount, loadKg }));
  if (measure === "oneRepMax") {
    const best = used.filter(({ amount, loadKg }) => loadKg && amount <= MAX_REPS).sort((a, b) => oneRepMax(b.loadKg!, b.amount) - oneRepMax(a.loadKg!, a.amount))[0];
    return best ? { value: Math.round(oneRepMax(best.loadKg!, best.amount) * 10) / 10, best } : null;
  }
  const byLoad = measure === "load" || measure === "help";
  const best = [...used].sort(byLoad ? hardestFirst(help) : (a, b) => b.amount - a.amount || harderBy(b.loadKg, a.loadKg, help))[0];
  if (!best || (byLoad && best.loadKg === null)) return null;
  return { value: byLoad ? best.loadKg! : best.amount, best };
}

/** One exercise over time, oldest first. Null when it isn't theirs to see. */
export async function getExerciseHistory(userId: string, exerciseId: string): Promise<ExerciseHistory | null> {
  const exercise = await db().exercise.findFirst({ where: { id: exerciseId, OR: [{ ownerId: null }, { ownerId: userId }] }, select: { name: true, loadType: true, timed: true, perSide: true } });
  if (!exercise) return null;
  await ensureChecked(userId);
  const [rows, records] = await Promise.all([
    db().exerciseLog.findMany({
      where: { exerciseId, sets: { some: COUNTED }, workout: { userId, status: { in: FINISHED } } }, orderBy: [{ workout: { day: "desc" } }, { workout: { startedAt: "desc" } }], take: MOST_SESSIONS,
      select: { workoutId: true, workout: { select: { day: true } }, sets: { orderBy: { position: "asc" }, select: { amount: true, loadKg: true, doubt: true, confirmed: true } } },
    }),
    datedBests(userId, exerciseId),
  ]);
  const sessions = new Map<string, { day: Day; sets: Done[] }>();
  for (const { workoutId, workout, sets } of rows.reverse()) sessions.set(workoutId, { day: asDay(workout.day), sets: [...(sessions.get(workoutId)?.sets ?? []), ...sets] });
  const kind = { name: exercise.name, loadType: exercise.loadType as LoadType };
  const help = isHelp(kind);
  const list = [...sessions].map(([workoutId, session]) => ({ workoutId, ...session }));
  const loads = new Set(list.flatMap(({ sets }) => sets.filter(counts).flatMap(({ loadKg }) => (loadKg === null ? [] : [loadKg]))));
  const estimates = list.filter(({ sets }) => pointOf(sets, "oneRepMax", help)).length;
  // The measure that most of the history has in common. An estimate from sets of more than 12 would mean little.
  const measure: Measure = kind.loadType === "weight" && !exercise.timed && estimates * 2 >= Math.max(1, list.length) && estimates ? "oneRepMax" : loads.size > 1 ? (help ? "help" : "load") : exercise.timed ? "hold" : "reps";
  const points = list.flatMap(({ workoutId, day, sets }): HistoryPoint[] => { const point = pointOf(sets, measure, help); return point ? [{ workoutId, day, ...point, sets: sets.filter(({ amount }) => amount > 0).length }] : []; });
  return { exerciseId, name: exercise.name, measure, perSide: exercise.perSide, points, records: records.map(({ record }) => record) };
}

export async function getBody(userId: string, today: Day): Promise<Body> {
  const rows = await db().measurement.findMany({ where: { userId }, orderBy: { day: "desc" }, take: MOST_ENTRIES });
  const entries = rows.reverse().filter((row) => row.weightKg !== null || row.waistCm !== null || row.bodyFatPct !== null);
  return bodyOf(entries.map(({ id, day, weightKg, waistCm, bodyFatPct }) => ({ id, day: asDay(day), weightKg, waistCm, bodyFatPct })), today);
}

/** Sets that look mistyped and weren't answered yet, newest first. */
export async function getChecks(userId: string, workoutId?: string): Promise<SetCheck[]> {
  await ensureChecked(userId);
  const rows = await db().setLog.findMany({
    where: { doubt: { not: null }, confirmed: false, exerciseLog: { workout: { userId, id: workoutId, status: { in: FINISHED } } } }, orderBy: [{ exerciseLog: { workout: { startedAt: "desc" } } }, { exerciseLog: { position: "asc" } }, { position: "asc" }], take: 50,
    include: { exerciseLog: { include: { workout: { select: { day: true } } } } },
  });
  return rows.map(({ position, amount, loadKg, doubt, guess, exerciseLog: log }) => ({
    workoutId: log.workoutId, exercise: log.position, set: position, amount, loadKg, exerciseId: log.exerciseId, name: log.name, loadType: log.loadType as LoadType, timed: log.timed, day: asDay(log.workout.day), doubt: doubt as SetCheck["doubt"], guess,
  }));
}

type Person = { id: string; units: Units; today: Day };
type Advised = { next: Suggestion; offer: Offer | null };
/** What each exercise of a planned workout starts with, without everything else the player needs. */
async function advise({ id: userId, units, today }: Person, workout: Awaited<ReturnType<typeof plannedDays>>[number], only?: ReadonlySet<string>): Promise<Record<string, Advised>> {
  const items = workout.exercises.filter((item) => !only || only.has(item.exerciseId));
  const place = workout.location as Place;
  const ids = items.map((item) => item.exerciseId);
  const [cards, library, input, declined] = await Promise.all([
    loadCards(userId, ids, { place, units, today, targets: new Map(items.map((item) => [item.exerciseId, item])) }), loadLibrary(db(), userId, ids), loadPlanInput(db(), userId, today), declinedOffers(userId),
  ]);
  const exclude = new Set(workout.exercises.map((item) => item.exerciseId));
  return Object.fromEntries(ids.flatMap((id) => {
    const advice = cards.get(id)?.advice;
    const from = library.find((exercise) => exercise.id === id);
    return advice ? [[id, { next: { kind: advice.kind, sets: advice.sets, reason: advice.reason }, offer: advice.ready && from && input ? findOffer(advice.ready, from, library, { input, place, exclude, declined }) : null }]] : [];
  }));
}

export async function getSuggestions(userId: string, key: string, today: Day, units: Units): Promise<Record<string, Advised>> {
  const workout = (await plannedDays(userId)).find((item) => item.key === key);
  return workout ? advise({ id: userId, units, today }, workout) : {};
}

/** Changes worth asking about, each with the first upcoming workout it would be in. Recovery weeks are no time for it. */
export async function getOffers(person: Person, ids: string[]): Promise<(Offer & { key: string })[]> {
  const [planned, logged] = await Promise.all([plannedDays(person.id), db().workoutLog.findMany({ where: { userId: person.id, plannedKey: { not: null } }, select: { plannedKey: true } })]);
  const done = new Set(logged.map((log) => log.plannedKey));
  const upcoming = planned.filter((workout) => workout.day >= person.today && !workout.recovery && !done.has(workout.key));
  const first = new Map<string, Set<string>>();
  for (const id of new Set(ids)) { const next = upcoming.find((workout) => workout.exercises.some((item) => item.exerciseId === id)); if (next) first.set(next.key, (first.get(next.key) ?? new Set()).add(id)); }
  const found = await Promise.all([...first].map(async ([key, only]) => Object.values(await advise(person, upcoming.find((workout) => workout.key === key)!, only)).flatMap(({ offer }) => (offer ? [{ ...offer, key }] : []))));
  return found.flat();
}

/** What to show after a workout: what was beaten, numbers to check, and exercises that are ready for a change. */
export async function getWorkoutResult(person: Person, workoutId: string): Promise<{ records: PersonalRecord[]; checks: SetCheck[]; offers: (Offer & { key: string })[] } | null> {
  const workout = await db().workoutLog.findFirst({ where: { id: workoutId, userId: person.id, status: { in: FINISHED } }, include: { exercises: { orderBy: { position: "asc" }, include: { sets: { orderBy: { position: "asc" } } } } } });
  if (!workout) return null;
  await ensureChecked(person.id);
  const ids = workout.exercises.map((item) => item.exerciseId);
  const [before, checks, offers] = await Promise.all([loadBests(person.id, ids, workout.startedAt), getChecks(person.id, workoutId), getOffers(person, ids)]);
  const records = newRecords(workout.exercises.map((item) => ({ ...item, loadType: item.loadType as LoadType })), before);
  return { records, checks, offers };
}

