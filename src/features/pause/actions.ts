"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { lockUser } from "@/features/plan/save";
import { asDate } from "@/features/progress/server";
import type { Reply } from "@/features/progress/types";
import { addDays, dayIn, formatDay, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { lastAllowed, overlaps, PAUSE_LIMITS, PAUSE_REASONS, type PauseReason } from "./pause";
import { getPauses, trainedBetween } from "./queries";

const no = (note: string): Reply => ({ ok: false, note });
const INVALID = no("That didn't look right. Try again.");
const TOO_LONG = no(`A pause can last up to ${PAUSE_LIMITS.days} days.`);
const OVERLAP = no("You already have a pause on some of those days.");
const GONE = no("That pause isn't there any more.");
const shown = (day: Day) => formatDay(day, { day: "numeric", month: "long" });
const day = z.iso.date();
const starting = z.object({ reason: z.enum(PAUSE_REASONS), from: day, to: day.nullish() }).strict();
const ending = z.object({ id: z.string().min(1).max(64), lastDay: day.optional() }).strict();

const done = (reply: Reply) => {
  if (reply.ok) revalidatePath("/", "layout");
  return reply;
};

/** Starts a pause, also one that began a while ago or starts later. Without a last day it stays open. */
export async function startPause(value: { reason: PauseReason; from: Day; to?: Day | null }): Promise<Reply> {
  const { id: userId, profile } = await requireUser();
  const input = starting.safeParse(value);
  if (!input.success) return INVALID;
  const { reason, from, to = null } = input.data;
  const today = dayIn(profile.timeZone);
  if (from < addDays(today, -PAUSE_LIMITS.startWithin) || from > addDays(today, PAUSE_LIMITS.startWithin)) return no(`Choose a start within ${PAUSE_LIMITS.startWithin} days of today.`);
  if (to && to < from) return no("The last day can't be before the first.");
  if (to && to > lastAllowed(from)) return TOO_LONG;
  return done(await db().$transaction(async (tx): Promise<Reply> => {
    await lockUser(tx, userId);
    const pauses = await getPauses(userId, today, tx);
    if (pauses.length >= PAUSE_LIMITS.most) return no("You have reached the limit of pauses.");
    const [trained] = await trainedBetween(tx, userId, from, today);
    if (trained && (!to || to >= trained)) return no(`You trained on ${shown(trained)}. Choose a last day off before that.`);
    if (!to && pauses.some((pause) => pause.from > from)) return no("You have another pause after this one. Add the last day off.");
    if (pauses.some((pause) => overlaps(pause, { from, to }))) return OVERLAP;
    // One that ended at a workout keeps that end, so deleting the workout later can't stretch it over this one.
    for (const pause of pauses) if (pause.to) await tx.trainingPause.updateMany({ where: { id: pause.id, userId }, data: { endsOn: asDate(pause.to) } });
    await tx.trainingPause.create({ data: { userId, reason, startsOn: asDate(from), endsOn: to && asDate(to) } });
    return { ok: true, note: to ? `Paused from ${shown(from)} to ${shown(to)}${to >= today ? ", or until your next workout" : ""}.` : `Paused from ${shown(from)}. Your next workout ends it.` };
  }));
}

/** Sets the last day of a pause. Left out, that is yesterday, or the day it had if that is earlier. Nothing is left of one that ends before it began. */
export async function endPause(value: { id: string; lastDay?: Day }): Promise<Reply> {
  const { id: userId, profile } = await requireUser();
  const input = ending.safeParse(value);
  if (!input.success) return INVALID;
  const today = dayIn(profile.timeZone);
  return done(await db().$transaction(async (tx): Promise<Reply> => {
    await lockUser(tx, userId);
    const pauses = await getPauses(userId, today, tx);
    const pause = pauses.find(({ id }) => id === input.data.id);
    if (!pause) return GONE;
    const yesterday = addDays(today, -1);
    const to = input.data.lastDay ?? (pause.to && pause.to < yesterday ? pause.to : yesterday);
    if (to < pause.from) {
      await tx.trainingPause.deleteMany({ where: { id: pause.id, userId } });
      return { ok: true, note: "Pause removed." };
    }
    if (to > lastAllowed(pause.from)) return TOO_LONG;
    const [trained] = await trainedBetween(tx, userId, pause.from, today);
    if (trained && to >= trained) return no(`You trained on ${shown(trained)}, so the pause ended before that.`);
    if (pauses.some((other) => other.id !== pause.id && overlaps(other, { from: pause.from, to }))) return OVERLAP;
    await tx.trainingPause.updateMany({ where: { id: pause.id, userId }, data: { endsOn: asDate(to) } });
    return { ok: true, note: to < today ? "Welcome back." : `Paused until ${shown(to)}.` };
  }));
}

export async function deletePause(id: string): Promise<Reply> {
  const { id: userId } = await requireUser();
  if (!z.string().min(1).max(64).safeParse(id).success) return INVALID;
  const { count } = await db().trainingPause.deleteMany({ where: { id, userId } });
  return done(count ? { ok: true, note: "Pause removed." } : GONE);
}
