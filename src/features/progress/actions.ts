"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { middleOf } from "@/features/diet/review";
import { swapPlanned } from "@/features/plan/actions";
import { lockUser } from "@/features/plan/save";
import { dayIn, formatDay, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { toShown, unitName } from "@/lib/units";
import { getOffers } from "./queries";
import { asDate, recheckDoubts } from "./server";
import type { Reply, SetPlace } from "./types";

const no = (note: string): Reply => ({ ok: false, note });
const INVALID = no("That didn't look right. Try again.");
const LONG = { timeout: 20_000 };
/** A weight further than this from the ones around it is asked about, as on the Diet screen. */
const SLIP = 0.08;
const MOST_ENTRIES = 5000;

const id = z.string().min(1).max(64);
const place = z.object({ workoutId: id, exercise: z.number().int().min(0).max(40), set: z.number().int().min(0).max(40), amount: z.number().int().min(0).max(7200), loadKg: z.number().min(0).max(1000).nullable() });
const answers = z.union([z.object({ right: z.literal(true) }).strict(), z.object({ amount: z.number().int().min(1).max(7200), loadKg: z.number().min(0).max(1000).nullable() }).strict()]);

/** Settles a set that looked mistyped. Its numbers must still be the ones the person was asked about. */
export async function answerCheck(at: SetPlace, answer: { right: true } | { amount: number; loadKg: number | null }): Promise<Reply> {
  const user = await requireUser();
  const input = z.object({ at: place, answer: answers }).safeParse({ at, answer });
  if (!input.success) return INVALID;
  const { workoutId, exercise, set, amount, loadKg } = input.data.at;
  const given = input.data.answer;
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    await tx.$queryRaw`SELECT 1 FROM workout_log WHERE id = ${workoutId} AND "userId" = ${user.id} FOR UPDATE`;
    const row = await tx.setLog.findFirst({ where: { position: set, amount, loadKg, exerciseLog: { position: exercise, workoutId, workout: { userId: user.id } } }, include: { exerciseLog: { select: { exerciseId: true } } } });
    if (!row) return no("Those numbers have changed. Open the workout to see them.");
    // What the person typed just now is their answer too, so it isn't questioned again.
    const numbers = "right" in given ? {} : { amount: given.amount, loadKg: given.loadKg };
    await tx.setLog.update({ where: { id: row.id }, data: { ...numbers, confirmed: true } });
    // Just later than the copy a phone may still send again, which would undo this. Anything really done after that copy stays later,
    // also on a phone with a slow clock. A yes changes no numbers, so it needs no new time.
    if (!("right" in given)) await tx.$executeRaw`
      UPDATE workout_log SET "editedAt" = "editedAt" + interval '1 millisecond', "checkedEdit" = CASE WHEN "checkedEdit" = "editedAt" THEN "editedAt" + interval '1 millisecond' ELSE "checkedEdit" END
      WHERE id = ${workoutId} AND "userId" = ${user.id}`;
    // The same numbers in other workouts may make sense now.
    await recheckDoubts(tx, user.id, row.exerciseLog.exerciseId);
    return { ok: true, note: "right" in given ? "Thanks. These numbers count now." : "Corrected." };
  }, LONG);
  revalidatePath("/", "layout");
  return reply;
}

/** Replaces an exercise in upcoming workouts, and only with what the app itself offers now. It is a new plan version, so it can be undone. */
export async function acceptOffer(from: string, to: string): Promise<Reply> {
  const user = await requireUser();
  if (!z.tuple([id, id]).safeParse([from, to]).success) return INVALID;
  const offers = await getOffers({ id: user.id, units: user.profile.units, today: dayIn(user.profile.timeZone) }, [from]);
  const offer = offers.find((item) => item.from === from && item.to === to);
  if (!offer) return no("That change isn't on offer any more.");
  return swapPlanned(offer.key, from, to, true);
}

/** Keeps the exercise. The same change isn't offered again for four weeks. */
export async function declineOffer(from: string, to: string): Promise<Reply> {
  const user = await requireUser();
  if (!z.tuple([id, id]).safeParse([from, to]).success) return INVALID;
  const known = await db().exercise.count({ where: { id: { in: [from, to] }, OR: [{ ownerId: null }, { ownerId: user.id }] } });
  if (from === to || known !== 2) return no("That exercise isn't in the library any more.");
  const key = { userId: user.id, fromId: from, toId: to };
  await db().offerAnswer.upsert({ where: { userId_fromId_toId: key }, create: { ...key, declinedAt: new Date() }, update: { declinedAt: new Date() } });
  revalidatePath("/", "layout");
  return { ok: true, note: "Nothing changes." };
}

const between = (least: number, most: number, unit: string) => z.number(`Enter ${least} to ${most}${unit}.`).min(least, `Enter ${least} to ${most}${unit}.`).max(most, `Enter ${least} to ${most}${unit}.`).nullable().optional();
const entry = z.object({
  day: z.iso.date("Choose a day."), weightKg: between(30, 300, " kg"), waistCm: between(40, 200, " cm"), bodyFatPct: between(3, 60, "%"), sure: z.boolean().optional(),
}).refine(({ weightKg, waistCm, bodyFatPct }) => [weightKg, waistCm, bodyFatPct].some((value) => value !== undefined), "Enter at least one number.");
export type Entry = { day: Day; weightKg?: number | null; waistCm?: number | null; bodyFatPct?: number | null; sure?: boolean };

/** Food targets are worked out from a weight, so one has to stay. */
const otherWeights = (tx: Parameters<typeof lockUser>[0], userId: string, day: Day) => tx.measurement.count({ where: { userId, weightKg: { not: null }, day: { not: asDate(day) } } });
const LAST_WEIGHT = no("Your food targets need at least one weight. Change this one, or add another first.");

/** One entry a day. A field left out stays as it was, and null clears it. */
export async function saveMeasurement(value: Entry): Promise<Reply> {
  const { id: userId, profile } = await requireUser();
  const input = entry.safeParse(value);
  if (!input.success) return no(input.error.issues[0]?.message ?? "That didn't look right. Try again.");
  const { day, sure, ...fields } = input.data;
  if (day > dayIn(profile.timeZone) || day < "1950-01-01") return no("Choose today or an earlier day.");
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    await lockUser(tx, userId);
    const key = { userId, day: asDate(day) };
    const old = await tx.measurement.findUnique({ where: { userId_day: key } });
    if (!old && (await tx.measurement.count({ where: { userId } })) >= MOST_ENTRIES) return no("You have reached the limit of entries.");
    if (fields.weightKg && !sure) {
      const near = { userId, weightKg: { not: null } };
      const [before, after] = await Promise.all([
        tx.measurement.findMany({ where: { ...near, day: { lt: key.day } }, orderBy: { day: "desc" }, take: 3, select: { weightKg: true } }),
        tx.measurement.findMany({ where: { ...near, day: { gt: key.day } }, orderBy: { day: "asc" }, take: 3, select: { weightKg: true } }),
      ]);
      const around = [...before, ...after].map((row) => row.weightKg!);
      const usual = around.length ? middleOf(around) : null;
      if (usual && Math.abs(fields.weightKg / usual - 1) > SLIP) {
        const shown = (kg: number) => `${toShown(kg, profile.units)}\u00a0${unitName(profile.units)}`;
        return { ok: false, ask: true, note: `Your weight around then was about ${shown(usual)}. Is ${shown(fields.weightKg)} right?` };
      }
    }
    const pick = (now: number | null | undefined, was: number | null | undefined) => (now === undefined ? (was ?? null) : now);
    const next = { weightKg: pick(fields.weightKg, old?.weightKg), waistCm: pick(fields.waistCm, old?.waistCm), bodyFatPct: pick(fields.bodyFatPct, old?.bodyFatPct) };
    if (old?.weightKg && next.weightKg === null && !(await otherWeights(tx, userId, day))) return LAST_WEIGHT;
    if (Object.values(next).every((number) => number === null)) await tx.measurement.deleteMany({ where: key });
    else await tx.measurement.upsert({ where: { userId_day: key }, create: { ...key, ...next }, update: next });
    return { ok: true, note: `Saved for ${formatDay(day, { day: "numeric", month: "long" })}.` };
  }, LONG);
  if (reply.ok) revalidatePath("/", "layout");
  return reply;
}

export async function deleteMeasurement(day: Day): Promise<Reply> {
  const { id: userId } = await requireUser();
  if (!z.iso.date().safeParse(day).success) return INVALID;
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    await lockUser(tx, userId);
    const key = { userId, day: asDate(day) };
    const old = await tx.measurement.findUnique({ where: { userId_day: key } });
    if (old?.weightKg && !(await otherWeights(tx, userId, day))) return LAST_WEIGHT;
    await tx.measurement.deleteMany({ where: key });
    return { ok: true, note: "Deleted." };
  }, LONG);
  if (reply.ok) revalidatePath("/", "layout");
  return reply;
}
