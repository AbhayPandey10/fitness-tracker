import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import type { MuscleGroup } from "@/features/exercises/catalog";
import type { Day } from "@/lib/days";
import { ENGINE_VERSION } from "./engine";
import type { DraftPhase, DraftWorkout, LibraryExercise, PlanDraft, PlanSummary, Place } from "./types";

const date = (day: string) => new Date(`${day}T00:00:00Z`);
const text = (value: Date) => value.toISOString().slice(0, 10);

/** A planned workout with the key it keeps through every version. */
export type KeyedWorkout = DraftWorkout & { key: string };
type Version = { startsOn: Day; weeks: number; engineVersion: number; summary: PlanSummary; phases: Omit<DraftPhase, "weeklySets">[]; workouts: KeyedWorkout[] };

/** Shared exercises and the person's own, without archived ones unless they are named in `keep`. */
export async function loadLibrary(tx: Prisma.TransactionClient, userId: string, keep: string[] = []) {
  const rows = await tx.exercise.findMany({ where: { AND: [{ OR: [{ archivedAt: null }, { id: { in: keep } }] }, { OR: [{ ownerId: null }, { ownerId: userId }] }] } });
  // The database keeps these lists as text. They were checked against the fixed lists before they were saved.
  return rows as unknown as LibraryExercise[];
}

/** Plan changes for one person happen one at a time. Call this first inside the transaction. */
export const lockUser = (tx: Prisma.TransactionClient, userId: string) => tx.$queryRaw`SELECT 1 FROM "user" WHERE id = ${userId} FOR UPDATE`;

/** Adds a new version and keeps every earlier one, so a change can be undone. */
async function addVersion(tx: Prisma.TransactionClient, userId: string, plan: Version, reason: string) {
  const { id: planId, versions } = await tx.plan.upsert({ where: { userId }, create: { userId }, update: {}, include: { versions: { orderBy: { number: "desc" }, take: 1, select: { number: true } } } });
  const version = await tx.planVersion.create({
    data: {
      planId, number: (versions[0]?.number ?? 0) + 1, reason, engineVersion: plan.engineVersion, startsOn: date(plan.startsOn), weeks: plan.weeks, summary: plan.summary,
      phases: { create: plan.phases.map(({ position, name, aim, firstWeek, lastWeek }) => ({ position, name, aim, firstWeek, lastWeek })) },
    },
  });
  const rows = await tx.plannedWorkout.createManyAndReturn({
    data: plan.workouts.map(({ key, day, week, recovery, title, groups, place, minutes }) => ({ versionId: version.id, key, day: date(day), week, recovery, title, groups, location: place, minutes })),
    select: { id: true, key: true },
  });
  const idByKey = new Map(rows.map((row) => [row.key, row.id]));
  await tx.plannedExercise.createMany({
    data: plan.workouts.flatMap(({ key, exercises }) => exercises.map(({ exerciseId, sets, low, high, restSec, inReserve }, position) => ({ workoutId: idByKey.get(key)!, position, exerciseId, sets, low, high, restSec, inReserve }))),
  });
  return version;
}

export const savePlan = (tx: Prisma.TransactionClient, userId: string, draft: PlanDraft, startsOn: Day, reason: string) =>
  addVersion(tx, userId, { ...draft, startsOn, engineVersion: ENGINE_VERSION, workouts: draft.workouts.map((workout) => ({ ...workout, key: randomUUID() })) }, reason);

/** The newest version, or an earlier one counted back from it, ready to be changed and saved again. */
export async function readVersion(tx: Prisma.TransactionClient, userId: string, back = 0): Promise<Version | null> {
  const version = await tx.planVersion.findFirst({
    where: { plan: { userId } }, orderBy: { number: "desc" }, skip: back,
    include: { phases: { orderBy: { position: "asc" } }, workouts: { orderBy: { day: "asc" }, include: { exercises: { orderBy: { position: "asc" } } } } },
  });
  if (!version) return null;
  return {
    startsOn: text(version.startsOn), weeks: version.weeks, engineVersion: version.engineVersion, summary: version.summary as unknown as PlanSummary, phases: version.phases,
    workouts: version.workouts.map(({ key, day, week, recovery, title, groups, location, minutes, exercises }) => ({ key, day: text(day), week, recovery, title, groups: groups as MuscleGroup[], place: location as Place, minutes, exercises })),
  };
}

/** Saves a changed copy of the current plan. Return null from `change` to save nothing. */
export async function revisePlan(tx: Prisma.TransactionClient, userId: string, reason: string, change: (plan: Version) => Partial<Version> | null) {
  await lockUser(tx, userId);
  const current = await readVersion(tx, userId);
  const changed = current && change(current);
  return changed ? addVersion(tx, userId, { ...current, ...changed }, reason) : null;
}

/** Brings back the version before the current one, as a new version. Doing it twice restores the change. */
export async function undoPlan(tx: Prisma.TransactionClient, userId: string) {
  await lockUser(tx, userId);
  const before = await readVersion(tx, userId, 1);
  return before ? addVersion(tx, userId, before, "You undid the last change") : null;
}
