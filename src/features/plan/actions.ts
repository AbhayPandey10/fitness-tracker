"use server";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { addDays, dayIn, formatDay } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { loadPlanInput } from "./context";
import { isAllowed, mainGroups, workoutMinutes } from "./engine";
import { weekNumber } from "./format";
import { loadLibrary, revisePlan, undoPlan } from "./save";

export type Reply = { ok: true; note: string } | { ok: false; note: string };
const gone: Reply = { ok: false, note: "That workout is no longer in your plan." };
const LONG = { timeout: 20_000 };
/** How far ahead a workout can be moved. */
const MOVE_DAYS = 14;

const loggedKeys = async (tx: Parameters<Parameters<ReturnType<typeof db>["$transaction"]>[0]>[0], userId: string) =>
  new Set((await tx.workoutLog.findMany({ where: { userId, plannedKey: { not: null } }, select: { plannedKey: true } })).map((log) => log.plannedKey));

export async function moveWorkout(key: string, day: string): Promise<Reply> {
  const { id, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < today || day > addDays(today, MOVE_DAYS)) return { ok: false, note: "Choose a day in the next two weeks." };
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    let problem = gone;
    const logged = await loggedKeys(tx, id);
    const saved = await revisePlan(tx, id, "You moved a workout", (plan) => {
      if (logged.has(key) || !plan.workouts.some((workout) => workout.key === key)) return null;
      if (plan.workouts.some((workout) => workout.day === day)) {
        problem = { ok: false, note: "There is already a workout on that day." };
        return null;
      }
      return { workouts: plan.workouts.map((workout) => (workout.key === key ? { ...workout, day, week: weekNumber(plan.startsOn, day, plan.weeks) } : workout)) };
    });
    return saved ? { ok: true, note: `Moved to ${formatDay(day, { weekday: "long", day: "numeric", month: "long" })}.` } : problem;
  }, LONG);
  revalidatePath("/", "layout");
  return reply;
}

export type SkipReason = "ill" | "sore" | "busy" | "away" | "rest" | "other";
const SKIP_REASONS: readonly string[] = ["ill", "sore", "busy", "away", "rest", "other"] satisfies SkipReason[];

export async function skipWorkout(key: string, reason?: SkipReason): Promise<Reply> {
  const { id } = await requireUser();
  const skipReason = reason && SKIP_REASONS.includes(reason) ? reason : null;
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    const workout = await tx.plannedWorkout.findFirst({ where: { key, version: { plan: { userId: id } } }, orderBy: { version: { number: "desc" } } });
    if (!workout || (await loggedKeys(tx, id)).has(key)) return gone;
    const now = new Date();
    await tx.workoutLog.create({ data: { id: randomUUID(), userId: id, plannedKey: key, day: workout.day, title: workout.title, location: workout.location, status: "skipped", skipReason, startedAt: now, finishedAt: now, editedAt: now } });
    return { ok: true, note: "Skipped. Your plan carries on from the next workout." };
  }, LONG);
  revalidatePath("/", "layout");
  return reply;
}

export async function unskipWorkout(key: string): Promise<Reply> {
  const { id } = await requireUser();
  await db().workoutLog.deleteMany({ where: { userId: id, plannedKey: key, status: "skipped" } });
  revalidatePath("/", "layout");
  return { ok: true, note: "Back in your plan." };
}

/** Swaps an exercise in one workout, or in this one and every later workout that is not logged yet. */
export async function swapPlanned(key: string, from: string, to: string, rest: boolean): Promise<Reply> {
  const { id, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  const reply = await db().$transaction(async (tx): Promise<Reply> => {
    const [library, input, logged] = await Promise.all([loadLibrary(tx, id), loadPlanInput(tx, id, today), loggedKeys(tx, id)]);
    const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
    const next = byId.get(to);
    const old = await tx.exercise.findFirst({ where: { id: from, OR: [{ ownerId: null }, { ownerId: id }] } });
    if (!next || !old || !input) return { ok: false, note: "That exercise isn't in the library any more." };
    let count = 0;
    let unsafe = false;
    const saved = await revisePlan(tx, id, `${next.name} instead of ${old.name}`, (plan) => {
      const start = plan.workouts.find((workout) => workout.key === key);
      if (!start) return null;
      const workouts = plan.workouts.map((workout) => {
        const chosen = workout.key === key || (rest && workout.day > start.day);
        if (!chosen || logged.has(workout.key) || !workout.exercises.some((item) => item.exerciseId === from) || workout.exercises.some((item) => item.exerciseId === to)) return workout;
        if (!isAllowed(next, input, new Set(input.equipment[workout.place]))) {
          unsafe ||= workout.key === key;
          return workout;
        }
        count++;
        const exercises = workout.exercises.map((item) => (item.exerciseId === from ? { ...item, exerciseId: to, low: next.low, high: next.high } : item));
        const groups = [...new Set(exercises.flatMap((item) => mainGroups(byId.get(item.exerciseId) ?? next).slice(0, 1)))];
        return { ...workout, exercises, groups, minutes: workoutMinutes(exercises, byId) };
      });
      return count ? { workouts } : null;
    });
    if (unsafe) return { ok: false, note: "That exercise doesn't fit your equipment or limits." };
    return saved ? { ok: true, note: rest ? `${next.name} replaces ${old.name} in ${count} ${count === 1 ? "workout" : "workouts"}.` : `${next.name} replaces ${old.name} in this workout.` } : gone;
  }, LONG);
  revalidatePath("/", "layout");
  return reply;
}

export async function undoPlanChange(): Promise<Reply> {
  const { id } = await requireUser();
  const saved = await db().$transaction((tx) => undoPlan(tx, id), LONG);
  revalidatePath("/", "layout");
  return saved ? { ok: true, note: "Your plan is back to how it was." } : { ok: false, note: "There is nothing to undo." };
}
