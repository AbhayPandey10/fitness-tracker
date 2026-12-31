import "server-only";
import { cache } from "react";
import type { Muscle } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import { addDays, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import type { PlanSummary } from "./types";

const text = (date: Date) => date.toISOString().slice(0, 10);

/** The current plan with a light row for each workout, or null before onboarding. */
export const getPlan = cache(async (userId: string) => {
  const version = await db().planVersion.findFirst({
    where: { plan: { userId } },
    orderBy: { number: "desc" },
    include: {
      phases: { orderBy: { position: "asc" } },
      workouts: { orderBy: { day: "asc" }, include: { exercises: { orderBy: { position: "asc" }, select: { sets: true, exercise: { select: { name: true, media: { where: { kind: "strip" }, take: 1, select: { src: true, frames: true } } } } } } } },
    },
  });
  if (!version) return null;
  const workouts = version.workouts.map(({ exercises, day, ...workout }) => ({ ...workout, day: text(day), sets: exercises.reduce((sum, item) => sum + item.sets, 0), names: exercises.map((item) => item.exercise.name), figure: exercises.find((item) => item.exercise.media.length)?.exercise }));
  const weeks = Array.from({ length: version.weeks }, (_, index) => {
    const list = workouts.filter((workout) => workout.week === index + 1);
    return { number: index + 1, sets: list.reduce((sum, workout) => sum + workout.sets, 0), recovery: list.some((workout) => workout.recovery) };
  });
  return { ...version, startsOn: text(version.startsOn), summary: version.summary as unknown as PlanSummary, workouts, weeks };
});
export type PlanView = NonNullable<Awaited<ReturnType<typeof getPlan>>>;

/** One planned workout from the newest version that has it. The user id is part of the search, so nobody can open someone else's. */
export async function getWorkout(userId: string, key: string) {
  const workout = await db().plannedWorkout.findFirst({
    where: { key, version: { plan: { userId } } }, orderBy: { version: { number: "desc" } },
    include: { version: { select: { number: true } }, exercises: { orderBy: { position: "asc" }, include: { exercise: { include: { media: { take: 1 } } } } } },
  });
  if (!workout || !(await isCurrent(userId, key, workout.version.number))) return null;
  return { ...workout, day: text(workout.day), exercises: workout.exercises.map((item) => ({ ...item, exercise: { ...item.exercise, tier: item.exercise.tier as Tier, primary: item.exercise.primary as Muscle[], secondary: item.exercise.secondary as Muscle[] } })) };
}

/** Workouts dropped by a plan change can only still be opened if they were logged. */
export async function isCurrent(userId: string, key: string, version: number) {
  const newest = await db().planVersion.findFirst({ where: { plan: { userId } }, orderBy: { number: "desc" }, select: { number: true } });
  return newest?.number === version || (await db().workoutLog.count({ where: { userId, plannedKey: key } })) > 0;
}

/** Days in the next two weeks without a workout. */
export async function freeDays(userId: string, today: Day) {
  const taken = new Set((await getPlan(userId))?.workouts.map((workout) => workout.day));
  return Array.from({ length: 14 }, (_, index) => addDays(today, index)).filter((day) => !taken.has(day));
}
