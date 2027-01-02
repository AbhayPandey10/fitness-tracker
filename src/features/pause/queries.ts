import "server-only";
import { asDate, asDay, FINISHED } from "@/features/progress/server";
import type { Prisma } from "@/generated/prisma/client";
import { dayIn, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import { PAUSE_LIMITS, settled, type Pause, type PauseReason } from "./pause";

/** As they are stored, newest first. One may have ended since, at a workout: use `getPauses`, or `pausedSpans` with the days trained. */
export async function loadPauses(tx: Prisma.TransactionClient, userId: string): Promise<Pause[]> {
  const rows = await tx.trainingPause.findMany({ where: { userId }, orderBy: [{ startsOn: "desc" }, { id: "asc" }], take: PAUSE_LIMITS.most, include: { user: { select: { profile: { select: { timeZone: true } } } } } });
  return rows.map(({ id, reason, startsOn, endsOn, createdAt, user }) => ({ id, reason: reason as PauseReason, from: asDay(startsOn), to: endsOn && asDay(endsOn), entered: dayIn(user.profile?.timeZone ?? "UTC", createdAt) }));
}

/** Days with a finished workout after one day, up to another, oldest first. */
export async function trainedBetween(tx: Prisma.TransactionClient, userId: string, after: Day, to: Day): Promise<Day[]> {
  const rows = await tx.workoutLog.findMany({ where: { userId, status: { in: FINISHED }, day: { gt: asDate(after), lte: asDate(to) } }, distinct: ["day"], orderBy: { day: "asc" }, select: { day: true } });
  return rows.map(({ day }) => asDay(day));
}

/** Newest first. One that ended at a workout has its real last day. */
export async function getPauses(userId: string, today: Day, tx: Prisma.TransactionClient = db()): Promise<Pause[]> {
  const pauses = await loadPauses(tx, userId);
  const first = pauses.at(-1);
  if (!first) return [];
  const trained = await trainedBetween(tx, userId, first.from, today);
  return pauses.map((pause) => settled(pause, trained, today));
}
