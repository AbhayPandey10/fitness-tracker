import "server-only";
import { randomUUID } from "node:crypto";
import { loadPerson, saveTargets } from "@/features/diet/server";
import { workOutTargets } from "@/features/diet/targets";
import { adjustPlan, planIsOver, rebuildPlan, suggestMode, type Adjusted, type Mode } from "@/features/plan/adjust";
import { loadPlanInput } from "@/features/plan/context";
import { generatePlan } from "@/features/plan/engine";
import { loadLibrary, lockUser, readVersion, revisePlan, savePlan } from "@/features/plan/save";
import type { LibraryExercise, PlanInput } from "@/features/plan/types";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { isComplete, readDraft, STEPS, type Answers, type Draft, type StepId } from "./steps";

const gymDaysOf = ({ place, week }: Answers) => (place.location === "gym" ? week.days : place.location === "both" ? place.gymDays.filter((day) => week.days.includes(day)) : []);

function toInput(answers: Answers, today: string, library: LibraryExercise[]): PlanInput {
  const { you, goal, level, week, place, limits } = answers;
  const known = new Set(library.map((exercise) => exercise.id));
  const gymDays = gymDaysOf(answers);
  return {
    age: you.age, experience: level.experience, goal: goal.goal, priorityGroups: goal.priorityGroups, minutes: week.minutes, startsOn: today,
    avoid: limits.avoid.filter((id) => known.has(id)), limitations: limits.limitations,
    days: week.days.map((weekday) => ({ weekday, place: gymDays.includes(weekday) ? "gym" : "home" })),
    equipment: { home: place.location === "gym" ? [] : place.home, gym: place.location === "home" ? [] : place.gym }, bandKg: place.home.includes("band") ? place.kg.band : [],
  };
}

export const changedSteps = (answers: unknown, applied: unknown): StepId[] => {
  const [now, before] = [readDraft(answers), readDraft(applied)];
  return STEPS.filter((step) => JSON.stringify(now[step]) !== JSON.stringify(before[step]));
};

/** Switching between kg and lb rounds a little. That is not a new weight or height. */
const differs = (now: number, before: number | undefined, room: number) => before === undefined || Math.abs(now - before) > room;
const newWeight = (now: Answers["you"], before: Draft["you"]) => differs(now.weightKg, before?.weightKg, 0.1);
/** Whether answers changed that decide how much food someone needs. Taste, allergies, equipment, units and priority muscles don't. */
function needsNewTargets(now: Answers, before: Draft) {
  const facts = ({ you, shape, goal, level, week }: Draft) => JSON.stringify([you?.age, you?.sex, shape?.physique, goal?.goal, goal?.targetWeightKg, level, week?.days.length, week?.minutes]);
  return facts(now) !== facts(before) || newWeight(now.you, before.you) || differs(now.you.heightCm, before.you?.heightCm, 1.3);
}

/** What applying the waiting answers would do to the plan, without saving anything. */
async function work(tx: Prisma.TransactionClient, userId: string, today: string, answers: Answers) {
  const [library, before, plan, logs] = await Promise.all([
    loadLibrary(tx, userId), loadPlanInput(tx, userId, today), readVersion(tx, userId),
    tx.workoutLog.findMany({ where: { userId, plannedKey: { not: null } }, select: { plannedKey: true } }),
  ]);
  const input = toInput(answers, today, library);
  if (!plan || !before) return { library, input, plan, mode: "restart" as const, make: () => null };
  const situation = { plan, before, input, library, today, logged: new Set(logs.map((log) => log.plannedKey)), newKey: randomUUID };
  const mode = planIsOver(plan, today) ? ("restart" as const) : suggestMode(before, input);
  return { library, input, plan, mode, make: (chosen: Mode): Adjusted | null => (chosen === "adjust" ? adjustPlan(situation) : chosen === "rebuild" ? rebuildPlan(situation) : null) };
}

export async function previewChange(userId: string, today: string) {
  const saved = await db().onboardingDraft.findUnique({ where: { userId } });
  const answers = readDraft(saved?.answers);
  if (!isComplete(answers)) return null;
  const { library, plan, mode, make } = await work(db(), userId, today, answers);
  const names = new Map(library.map((exercise) => [exercise.id, exercise.name]));
  const next = mode === "adjust" || mode === "rebuild" ? make(mode) : null;
  const soon = (workouts: { key: string; day: string; title: string; minutes: number; exercises: { exerciseId: string }[] }[]) =>
    workouts.filter((workout) => workout.day >= today).slice(0, 4).map(({ key, day, title, minutes, exercises }) => ({ key, day, title, minutes, exercises: exercises.map((item) => names.get(item.exerciseId) ?? "Removed exercise") }));
  return { changed: changedSteps(saved?.answers, saved?.applied), mode, notes: next?.notes ?? [], before: soon(plan?.workouts ?? []), after: soon(next?.workouts ?? []) };
}

/** Saves the answers to the person's profile and changes the plan in the chosen way, all or nothing. */
export async function applyAnswers(userId: string, today: string, answers: Answers, mode: Mode | "none") {
  const { you, shape, goal, level, week, place, limits, food, meals } = answers;
  const day = new Date(`${today}T00:00:00Z`);
  await db().$transaction(async (tx) => {
    // One person finishing twice at once must not mix two plans.
    await lockUser(tx, userId);
    const applied = readDraft((await tx.onboardingDraft.findUnique({ where: { userId } }))?.applied);
    const is = <T,>(a: T, b: T | undefined) => JSON.stringify(a) === JSON.stringify(b);
    // Worked out before anything below changes what "before" means.
    const { library, input, plan, make } = await work(tx, userId, today, answers);

    const bornOn = new Date(day);
    bornOn.setUTCFullYear(bornOn.getUTCFullYear() - you.age);
    await tx.profile.update({ where: { userId }, data: { units: you.units, sex: you.sex, heightCm: you.heightCm, physique: shape.physique, experience: level.experience, activity: level.activity, ...(you.age !== applied.you?.age && { bornOn }), ...(!plan && { onboardedAt: new Date() }) } });
    // An old weight must not be stored again as if it were measured today.
    const measured = {
      ...(newWeight(you, applied.you) && { weightKg: you.weightKg }),
      ...(shape.waistCm !== (applied.shape?.waistCm ?? null) && { waistCm: shape.waistCm }),
      ...(shape.bodyFatPct !== (applied.shape?.bodyFatPct ?? null) && { bodyFatPct: shape.bodyFatPct }),
    };
    if (Object.keys(measured).length) await tx.measurement.upsert({ where: { userId_day: { userId, day } }, create: { userId, day, ...measured }, update: measured });
    if (!is(goal, applied.goal)) await tx.goal.create({ data: { userId, type: goal.goal, priorityGroups: goal.priorityGroups, targetWeightKg: goal.targetWeightKg } });
    const setup = { location: place.location, days: week.days, gymDays: gymDaysOf(answers), minutes: week.minutes, limitations: limits.limitations, avoidExerciseIds: input.avoid };
    await tx.trainingSetup.upsert({ where: { userId }, create: { userId, ...setup }, update: setup });
    await tx.userEquipment.deleteMany({ where: { userId } });
    await tx.userEquipment.createMany({
      data: (["home", "gym"] as const).flatMap((location) => input.equipment[location].map((item) => ({ userId, item, location, kg: location === "home" && item in place.kg ? place.kg[item as keyof typeof place.kg] : [] }))),
    });
    const diet = { ...food, ...meals };
    await tx.dietProfile.upsert({ where: { userId }, create: { userId, ...diet }, update: diet });
    // Earlier days keep their targets. Numbers changed by a review also stay when the answers behind them did.
    if (needsNewTargets(answers, applied) || !(await tx.dailyTarget.count({ where: { userId } }))) {
      const person = await loadPerson(tx, userId, today);
      if (person) await saveTargets(tx, userId, today, person, workOutTargets(person), plan ? "answers" : "setup");
    }
    await tx.onboardingDraft.update({ where: { userId }, data: { answers, applied: answers } });

    if (!plan || mode === "restart") await savePlan(tx, userId, generatePlan(input, library), today, plan ? "You started a new plan" : "Your first plan");
    else if (mode !== "none") await revisePlan(tx, userId, "You changed your answers", () => make(mode));
  }, { timeout: 20_000 });
}
