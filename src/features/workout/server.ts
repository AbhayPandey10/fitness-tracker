import "server-only";
import type { Equipment, LoadType, Muscle, Pattern } from "@/features/exercises/catalog";
import { EQUIPMENT } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import { loadPlanInput } from "@/features/plan/context";
import { isCurrent } from "@/features/plan/queries";
import { loadLibrary } from "@/features/plan/save";
import { suggestSwaps } from "@/features/plan/swaps";
import type { LibraryExercise, Place } from "@/features/plan/types";
import { findOffer } from "@/features/progress/offers";
import { plain, suggest, suggestLater, type Advice, type Target } from "@/features/progress/progression";
import { bodyWeight, checkWorkouts, declinedOffers, ensureChecked, loadBests, loadPasts, loadUsuals, trainedDays } from "@/features/progress/server";
import { counts } from "@/features/progress/typos";
import { unloggedOf } from "@/features/progress/unlogged";
import type { Prisma } from "@/generated/prisma/client";
import { dayIn, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import type { SessionInput } from "./schema";
import type { Bundle, ExerciseCard, Session, Status } from "./types";

const text = (date: Date) => date.toISOString().slice(0, 10);

const logWith = { exercises: { orderBy: { position: "asc" as const }, include: { sets: { orderBy: { position: "asc" as const } } } } };
type LogRow = Prisma.WorkoutLogGetPayload<{ include: typeof logWith }>;

const toSession = (row: LogRow): Session => ({
  id: row.id, plannedKey: row.plannedKey, day: text(row.day), title: row.title, location: row.location, status: row.status as Status, notes: row.notes,
  startedAt: row.startedAt.toISOString(), finishedAt: row.finishedAt?.toISOString() ?? null, editedAt: row.editedAt.toISOString(),
  exercises: row.exercises.map(({ exerciseId, name, loadType, timed, perSide, targetSets, plannedSets, low, high, restSec, inReserve, sets }) => ({
    exerciseId, name, loadType: loadType as LoadType, timed, perSide, targetSets, ...(plannedSets && { plannedSets }), low, high, restSec, inReserve,
    sets: sets.map((set) => ({ amount: set.amount, loadKg: set.loadKg, inReserve: set.inReserve, doneAt: set.doneAt.toISOString(), ...(set.confirmed && { confirmed: true }), ...(set.doubt && !set.confirmed && { doubt: set.doubt as "load" | "amount", guess: set.guess }) })),
  })),
});

/** An empty bar, and about as much as a backpack should hold. */
const [BAR, FULL_BACKPACK] = [20, 20];
type Situation = { place: Place; units: Bundle["units"]; today: Day; targets: ReadonlyMap<string, Omit<Target, "low" | "high"> & Partial<Target>> };
export type Card = ExerciseCard & { advice: Advice };

/** What each exercise needs in the player: details, figures, last time's sets, the weights the person owns and what to start with. */
export async function loadCards(userId: string, ids: string[], { place, units, today, targets }: Situation) {
  await ensureChecked(userId);
  const [rows, pasts, bests, usuals, bodyKg, trained, equipment] = await Promise.all([
    db().exercise.findMany({ where: { id: { in: ids }, OR: [{ ownerId: null }, { ownerId: userId }] }, include: { media: { select: { kind: true, src: true, frames: true } } } }),
    loadPasts(userId, ids), loadBests(userId, ids), loadUsuals(db(), userId, ids), bodyWeight(db(), userId, today), trainedDays(userId),
    db().userEquipment.findMany({ where: { userId, location: place } }),
  ]);
  const owned = new Map(equipment.map((item) => [item.item, item.kg]));
  return new Map(rows.map((row): [string, Card] => {
    const loaded = row.needs.flatMap((need) => need.split("/")).find((item) => EQUIPMENT[item as Equipment]?.load === row.loadType);
    const own = (loaded && owned.get(loaded)) || [];
    const loadType = row.loadType as LoadType;
    const pattern = row.pattern as Pattern;
    // Only plates, or only weight added to the body, so it can go down to 0.
    const unlogged = unloggedOf({ exerciseId: row.id, name: row.name, loadType });
    const history = pasts.get(row.id) ?? [];
    const target = { sets: 3, inReserve: 2, ...targets.get(row.id) };
    const situation = {
      exercise: { name: row.name, loadType, timed: row.timed, perSide: row.perSide, pattern, ...unlogged }, history, place, bodyKg, today, trained, lastTrained: trained[0] ?? null, units, owned: own,
      target: { ...target, low: target.low ?? row.low, high: target.high ?? row.high }, ...(unlogged ? { least: 0 } : loaded === "barbell" && { least: BAR }), ...(loaded === "backpack" && { most: FULL_BACKPACK }),
    };
    const advice = suggest(situation);
    const done = history.filter((past) => past.sets.some(counts));
    const last = (loadType === "bodyweight" ? undefined : done.find((past) => past.place === place)) ?? done[0];
    return [row.id, {
      exerciseId: row.id, name: row.name, tier: row.tier as Tier, loadType, timed: row.timed, perSide: row.perSide, low: row.low, high: row.high, pattern,
      primary: row.primary as Muscle[], secondary: row.secondary as Muscle[], instructions: row.instructions, mistakes: row.mistakes, media: row.media,
      owned: own, last: last ? { day: last.day, sets: last.sets.filter(counts).map(({ amount, loadKg }) => ({ amount, loadKg })) } : null,
      next: plain(advice), later: suggestLater(situation), bests: bests.get(row.id) ?? [], usual: usuals.get(row.id) ?? null, unlogged, advice,
    }];
  }));
}

/** One planned workout from the current plan with everything the player needs offline. */
export async function getBundle(user: { id: string; profile: { units: Bundle["units"]; timeZone: string } }, key: string): Promise<Bundle | null> {
  const { id: userId, profile } = user;
  const workout = await db().plannedWorkout.findFirst({ where: { key, version: { plan: { userId } } }, orderBy: { version: { number: "desc" } }, include: { version: { select: { number: true } }, exercises: { orderBy: { position: "asc" } } } });
  if (!workout || !(await isCurrent(userId, key, workout.version.number))) return null;
  const today = dayIn(profile.timeZone);
  const [library, input, declined, bodyKg, log] = await Promise.all([
    loadLibrary(db(), userId, workout.exercises.map((item) => item.exerciseId)), loadPlanInput(db(), userId, today), declinedOffers(userId), bodyWeight(db(), userId, today),
    db().workoutLog.findFirst({ where: { userId, plannedKey: key, status: { not: "skipped" } }, orderBy: { startedAt: "desc" }, include: logWith }),
  ]);
  const place = workout.location as Place;
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  const exclude = new Set(workout.exercises.map((item) => item.exerciseId));
  const swaps = new Map(workout.exercises.map(({ exerciseId }) => {
    const current: LibraryExercise | undefined = byId.get(exerciseId);
    return [exerciseId, current && input ? suggestSwaps(current, library, { ...input, have: new Set(input.equipment[place]), exclude }) : []];
  }));
  // A swap is done with its own range, and with the sets and effort of what it replaces.
  const targets = new Map<string, Omit<Target, "low" | "high"> & Partial<Target>>();
  for (const { exerciseId, sets, inReserve } of workout.exercises) for (const { exercise } of swaps.get(exerciseId)!) if (!targets.has(exercise.id)) targets.set(exercise.id, { sets, inReserve });
  for (const { exerciseId, sets, low, high, inReserve } of workout.exercises) targets.set(exerciseId, { sets, low, high, inReserve });
  const cards = await loadCards(userId, [...exclude, ...[...swaps.values()].flat().map(({ exercise }) => exercise.id)], { place, units: profile.units, today, targets });
  const show = (card: Card): ExerciseCard & { advice?: undefined } => ({ ...card, advice: undefined });
  const offerFor = (id: string, { ready }: Advice) => { const from = byId.get(id); return ready && from && input ? findOffer(ready, from, library, { input, place, exclude, declined }) : null; };
  return {
    owner: userId, key, day: text(workout.day), title: workout.title, location: place, minutes: workout.minutes, recovery: workout.recovery, units: profile.units, timeZone: profile.timeZone,
    log: log && toSession(log), bodyKg,
    exercises: workout.exercises.flatMap(({ exerciseId, sets, low, high, restSec, inReserve }) => {
      const card = cards.get(exerciseId);
      return card ? [{ ...show(card), sets, low, high, restSec, inReserve, offer: offerFor(exerciseId, card.advice), swaps: swaps.get(exerciseId)!.flatMap(({ exercise, reason }) => { const found = cards.get(exercise.id); return found ? [{ ...show(found), reason }] : []; }) }] : [];
    }),
  };
}

export type SaveResult = "saved" | "older" | "missing" | "invalid";

/** Stores a whole workout. Sending the same one twice is safe, and an older copy never replaces a newer one. */
export async function saveSession(userId: string, input: SessionInput): Promise<SaveResult> {
  return db().$transaction(async (tx) => {
    const [old] = await tx.$queryRaw<{ userId: string; editedAt: Date }[]>`SELECT "userId", "editedAt" FROM workout_log WHERE id = ${input.id} FOR UPDATE`;
    if (old && old.userId !== userId) return "missing";
    // A phone with a wrong clock must not block later changes.
    const editedAt = new Date(Math.min(Date.parse(input.editedAt), Date.now()));
    if (old && old.editedAt > editedAt) return "older";
    const [exercises, planned, before] = await Promise.all([
      tx.exercise.findMany({ where: { id: { in: input.exercises.map((item) => item.exerciseId) }, OR: [{ ownerId: null }, { ownerId: userId }] } }),
      input.plannedKey ? tx.plannedWorkout.count({ where: { key: input.plannedKey, version: { plan: { userId } } } }) : 0,
      tx.exerciseLog.findMany({ where: { workoutId: input.id }, include: { sets: { where: { confirmed: true }, select: { amount: true, loadKg: true } } } }),
    ]);
    // What was true when the exercise was first logged stays, even if the exercise is edited later.
    const known = new Map([...exercises, ...before.map((item) => ({ ...item, id: item.exerciseId }))].map((item) => [item.id, item]));
    if (input.exercises.some((item) => !known.has(item.exerciseId))) return "invalid";
    // "Yes, that's right" holds for as long as the numbers do, also when an older copy of the app sends them again.
    const confirmed = new Set(before.flatMap((item) => item.sets.map((set) => `${item.exerciseId} ${set.amount} ${set.loadKg}`)));
    const row = {
      day: new Date(`${input.day}T00:00:00Z`), plannedKey: planned ? input.plannedKey : null, title: input.title, location: input.location, status: input.status, notes: input.notes,
      startedAt: new Date(input.startedAt), finishedAt: input.finishedAt ? new Date(input.finishedAt) : null, editedAt, checkedBy: null,
    };
    await tx.workoutLog.upsert({ where: { id: input.id }, create: { ...row, id: input.id, userId }, update: row });
    await tx.exerciseLog.deleteMany({ where: { workoutId: input.id } });
    for (const [position, { exerciseId, sets, targetSets, plannedSets, low, high, restSec, inReserve }] of input.exercises.entries()) {
      const { name, loadType, timed, perSide } = known.get(exerciseId)!;
      await tx.exerciseLog.create({
        data: { workoutId: input.id, position, exerciseId, name, loadType, timed, perSide, targetSets, plannedSets, low, high, restSec, inReserve, sets: { create: sets.map((set, index) => ({ ...set, confirmed: set.confirmed ?? confirmed.has(`${exerciseId} ${set.amount} ${set.loadKg}`), position: index, doneAt: new Date(set.doneAt) })) } },
      });
    }
    await checkWorkouts(tx, userId, { id: input.id });
    return "saved";
  }, { timeout: 15_000 });
}

export async function getLog(userId: string, id: string) {
  const row = await db().workoutLog.findFirst({ where: { id, userId }, include: logWith });
  return row && toSession(row);
}

export type LogLine = { id: string; plannedKey: string | null; day: string; title: string; status: Status; sets: number; minutes: number | null };
/** Newest first, one light line for each workout. */
export async function listLogs(userId: string, take = 60): Promise<LogLine[]> {
  const rows = await db().workoutLog.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take, include: { exercises: { select: { _count: { select: { sets: true } } } } } });
  return rows.map((row) => ({
    id: row.id, plannedKey: row.plannedKey, day: text(row.day), title: row.title, status: row.status as Status, sets: row.exercises.reduce((sum, item) => sum + item._count.sets, 0),
    minutes: row.finishedAt && row.status !== "skipped" ? Math.max(1, Math.round((row.finishedAt.getTime() - row.startedAt.getTime()) / 60_000)) : null,
  }));
}

const RANK: Record<Status, number> = { completed: 3, partial: 2, active: 1, skipped: 0 };
/** The most complete log for each planned workout. */
export async function logsByKey(userId: string) {
  const rows = await db().workoutLog.findMany({ where: { userId, plannedKey: { not: null } }, select: { id: true, plannedKey: true, status: true, day: true } });
  const best = new Map<string, { id: string; status: Status; day: string }>();
  for (const { id, plannedKey, status, day } of rows) {
    const old = best.get(plannedKey!);
    if (!old || RANK[status as Status] > RANK[old.status]) best.set(plannedKey!, { id, status: status as Status, day: text(day) });
  }
  return best;
}
