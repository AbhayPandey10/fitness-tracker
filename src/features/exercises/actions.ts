"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { randomUUID } from "node:crypto";
import { adjustPlan } from "@/features/plan/adjust";
import { loadPlanInput } from "@/features/plan/context";
import { insertExercise, type Insert } from "@/features/plan/insert";
import { loadLibrary, lockUser, revisePlan } from "@/features/plan/save";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { neighbours } from "./ladder";
import { derive, readExerciseForm } from "./schema";
import { sameExercise } from "./search";

export type SaveErrors = Record<string, string>;
const LONG = { timeout: 20_000 };
/** More than anyone needs, and enough to stop a runaway script. */
const MOST = 500;

/** Adds an exercise, or changes one the person added. Anything wrong comes back beside its question. */
export async function saveExercise(id: string | null, entries: Record<string, string[]>): Promise<{ errors: SaveErrors }> {
  const user = await requireUser();
  const { data, errors } = readExerciseForm(entries);
  if (errors) return { errors };
  const result = await db().$transaction(async (tx): Promise<{ id: string } | { errors: SaveErrors }> => {
    await lockUser(tx, user.id);
    const mine = id ? await tx.exercise.findFirst({ where: { id, ownerId: user.id } }) : null;
    if (id && !mine) return { errors: { form: "You can only change exercises you added." } };
    const library = await tx.exercise.findMany({ where: { archivedAt: null, id: { not: id ?? "" }, OR: [{ ownerId: null }, { ownerId: user.id }] }, select: { id: true, name: true, aliases: true } });
    const twin = sameExercise(data.name, library);
    if (twin) return { errors: { name: twin.name.toLowerCase() === data.name.toLowerCase() ? "That one is already in the library." : `That one is already in the library as ${twin.name}.` } };
    if (!id && (await tx.exercise.count({ where: { ownerId: user.id } })) >= MOST) return { errors: { form: `You can add up to ${MOST} exercises.` } };
    const values = { ...data, ...derive(data) };
    const self = id ?? randomUUID();
    const easierId = neighbours({ ...values, id: self, staple: 1, easierId: null }, await loadLibrary(tx, user.id)).easier?.id ?? null;
    await (id ? tx.exercise.update({ where: { id }, data: { ...values, easierId } }) : tx.exercise.create({ data: { ...values, id: self, easierId, ownerId: user.id } }));
    return { id: self };
  }, LONG);
  if ("errors" in result) return result;
  revalidatePath("/", "layout");
  redirect(`/exercises/${result.id}?saved=${id ? "changes" : "new"}`);
}

/** Hides an exercise the person added. Logs keep it, and upcoming workouts get the closest match instead. */
export async function archiveExercise(id: string): Promise<{ ok: boolean; note: string }> {
  const user = await requireUser();
  const today = dayIn(user.profile.timeZone);
  const reply = await db().$transaction(async (tx) => {
    await lockUser(tx, user.id);
    const mine = await tx.exercise.findFirst({ where: { id, ownerId: user.id, archivedAt: null } });
    if (!mine) return { ok: false, note: "You can only archive exercises you added." };
    const [library, before, logs] = [await loadLibrary(tx, user.id), await loadPlanInput(tx, user.id, today), await tx.workoutLog.findMany({ where: { userId: user.id, plannedKey: { not: null } }, select: { plannedKey: true } })];
    let changes: string[] = [];
    if (before) {
      const logged = new Set(logs.map((log) => log.plannedKey));
      await revisePlan(tx, user.id, `You archived ${mine.name}`, (plan) => {
        if (!plan.workouts.some((workout) => workout.day >= today && !logged.has(workout.key) && workout.exercises.some((item) => item.exerciseId === id))) return null;
        const { workouts, phases, summary, notes } = adjustPlan({ plan, before, input: { ...before, avoid: [...before.avoid, id] }, library, today, logged, newKey: randomUUID });
        changes = notes;
        return { workouts, phases, summary: { ...summary, notes: plan.summary.notes } };
      });
    }
    await tx.exercise.update({ where: { id }, data: { archivedAt: new Date() } });
    return { ok: true, note: `Archived. ${changes.map((change) => `${change}.`).join(" ")} Your past workouts still show it.`.replace("  ", " ") };
  }, LONG);
  revalidatePath("/", "layout");
  return reply;
}

export async function restoreExercise(id: string): Promise<{ ok: boolean; note: string }> {
  const user = await requireUser();
  const reply = await db().$transaction(async (tx) => {
    await lockUser(tx, user.id);
    const mine = await tx.exercise.findFirst({ where: { id, ownerId: user.id } });
    if (!mine) return { ok: false, note: "You can only bring back exercises you added." };
    const twin = sameExercise(mine.name, await tx.exercise.findMany({ where: { archivedAt: null, id: { not: id }, OR: [{ ownerId: null }, { ownerId: user.id }] }, select: { name: true, aliases: true } }));
    if (twin) return { ok: false, note: `The library already has this one as ${twin.name}.` };
    await tx.exercise.update({ where: { id }, data: { archivedAt: null } });
    return { ok: true, note: "Back in your library." };
  });
  revalidatePath("/", "layout");
  return reply;
}

export async function addToPlan(insert: Insert): Promise<{ ok: boolean; note: string }> {
  const user = await requireUser();
  const today = dayIn(user.profile.timeZone);
  const reply = await db().$transaction(async (tx) => {
    const [library, input, logs] = [await loadLibrary(tx, user.id), await loadPlanInput(tx, user.id, today), await tx.workoutLog.findMany({ where: { userId: user.id, plannedKey: { not: null } }, select: { plannedKey: true } })];
    const exercise = library.find((item) => item.id === insert.exerciseId);
    let count = 0;
    const saved = exercise && input && (await revisePlan(tx, user.id, `You added ${exercise.name}`, (plan) => {
      const result = insertExercise({ workouts: plan.workouts, library, input, logged: new Set(logs.map((log) => log.plannedKey)) }, insert);
      count = result?.count ?? 0;
      return result && { workouts: result.workouts };
    }));
    return saved ? { ok: true, note: `Added to ${count} ${count === 1 ? "workout" : "workouts"}.` } : { ok: false, note: "Your plan has changed since this page opened. Reload it and try again." };
  }, LONG);
  if (reply.ok) revalidatePath("/", "layout");
  return reply;
}
