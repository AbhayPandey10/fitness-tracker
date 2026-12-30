import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { ENGINE_VERSION } from "./engine";
import type { LibraryExercise, PlanDraft } from "./types";

const date = (day: string) => new Date(`${day}T00:00:00Z`);

/** Shared exercises and the person's own, without archived ones. */
export async function loadLibrary(tx: Prisma.TransactionClient, userId: string) {
  const rows = await tx.exercise.findMany({ where: { archivedAt: null, OR: [{ ownerId: null }, { ownerId: userId }] } });
  // The database keeps these lists as text. They were checked against the fixed lists before they were saved.
  return rows as unknown as LibraryExercise[];
}

/** Adds a new version and keeps every earlier one, so a change can be undone. */
export async function savePlan(tx: Prisma.TransactionClient, userId: string, draft: PlanDraft, startsOn: string, reason: string) {
  const plan = await tx.plan.upsert({ where: { userId }, create: { userId }, update: {}, include: { versions: { orderBy: { number: "desc" }, take: 1, select: { number: true } } } });
  const version = await tx.planVersion.create({
    data: {
      planId: plan.id, number: (plan.versions[0]?.number ?? 0) + 1, reason, engineVersion: ENGINE_VERSION, startsOn: date(startsOn), weeks: draft.weeks, summary: draft.summary,
      phases: { create: draft.phases.map(({ position, name, aim, firstWeek, lastWeek }) => ({ position, name, aim, firstWeek, lastWeek })) },
    },
  });
  const workouts = await tx.plannedWorkout.createManyAndReturn({
    data: draft.workouts.map((workout) => ({ versionId: version.id, day: date(workout.day), week: workout.week, recovery: workout.recovery, title: workout.title, groups: workout.groups, location: workout.place, minutes: workout.minutes })),
    select: { id: true, day: true },
  });
  const idByDay = new Map(workouts.map((workout) => [workout.day.toISOString().slice(0, 10), workout.id]));
  await tx.plannedExercise.createMany({ data: draft.workouts.flatMap((workout) => workout.exercises.map((exercise, position) => ({ ...exercise, position, workoutId: idByDay.get(workout.day)! }))) });
  return version;
}
