import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { loadPlanInput } from "@/features/plan/context";
import type { Day } from "@/lib/days";
import { effectiveTargets, type Fitted } from "./effective";
import { workOutTargets, type Person, type Step, type WorkedOut } from "./targets";
import type { DietRules, FoodInfo, MealInfo } from "./types";

export type Mark = "favourite" | "hidden";
type Tx = Prisma.TransactionClient;
/** Targets are looked at again after this many days. */
export const REVIEW_DAYS = 14;

export const asDate = (day: Day) => new Date(`${day}T00:00:00Z`);
export const asDay = (date: Date): Day => date.toISOString().slice(0, 10);

/** What the calorie formula needs, with the newest weigh-in, or null before setup is finished. */
export async function loadPerson(tx: Tx, userId: string, today: Day): Promise<Person | null> {
  const input = await loadPlanInput(tx, userId, today);
  const profile = await tx.profile.findUnique({ where: { userId } });
  const goal = await tx.goal.findFirst({ where: { userId }, orderBy: { createdAt: "desc" }, select: { targetWeightKg: true } });
  const weighed = await tx.measurement.findFirst({ where: { userId, weightKg: { not: null }, day: { lte: asDate(today) } }, orderBy: { day: "desc" }, select: { weightKg: true } });
  if (!input || !profile?.sex || !profile.heightCm || !profile.activity || !profile.physique || !weighed?.weightKg) return null;
  return {
    sex: profile.sex, age: input.age, heightCm: profile.heightCm, weightKg: weighed.weightKg, physique: profile.physique as Person["physique"], activity: profile.activity as Person["activity"],
    goal: input.goal, experience: input.experience, targetWeightKg: goal?.targetWeightKg ?? null, trainingDays: input.days.length, minutes: input.minutes,
  };
}

export async function loadRules(tx: Tx, userId: string): Promise<DietRules | null> {
  const row = await tx.dietProfile.findUnique({ where: { userId }, omit: { userId: true, updatedAt: true } });
  // The database keeps these lists as text. They were checked against the fixed lists before they were saved.
  return row as DietRules | null;
}

type FoodRow = Prisma.FoodGetPayload<object>;
export const toFood = ({ id, name, aliases, kcal, protein, carbs, fat, fibre, origins, allergens, cost, unitName, unitGrams }: FoodRow) =>
  ({ id, name, aliases, per100: { kcal, protein, carbs, fat, fibre }, origins, allergens, cost, unitName, unitGrams }) as FoodInfo;

/** Shared foods and the person's own, or one of them. */
export async function loadFoods(tx: Tx, userId: string, id?: string): Promise<(FoodInfo & { own: boolean })[]> {
  const rows = await tx.food.findMany({ where: { id, archivedAt: null, OR: [{ ownerId: null }, { ownerId: userId }] } });
  return rows.map((row) => ({ ...toFood(row), own: row.ownerId !== null }));
}

/** Shared meals and the person's own, or one of them. Archived ones are left out. */
export async function loadMeals(tx: Tx, userId: string, id?: string): Promise<MealInfo[]> {
  const rows = await tx.meal.findMany({ where: { id, archivedAt: null, OR: [{ ownerId: null }, { ownerId: userId }] }, include: { ingredients: { orderBy: { position: "asc" } } }, orderBy: { id: "asc" } });
  // Each food is read once, however many meals use it.
  const foods = await tx.food.findMany({ where: { id: { in: [...new Set(rows.flatMap((row) => row.ingredients.map((item) => item.foodId)))] }, OR: [{ ownerId: null }, { ownerId: userId }] } });
  const byId = new Map(foods.map((food) => [food.id, toFood(food)]));
  return rows.flatMap(({ id: mealId, name, cuisine, slots, minutes, ahead, steps, portion, least, most, step, ingredients }) => {
    // A meal with an ingredient that can't be read can't be checked for allergens either.
    if (!ingredients.length || ingredients.some((item) => !byId.has(item.foodId))) return [];
    const items = ingredients.map(({ foodId, grams }) => ({ food: byId.get(foodId)!, grams }));
    return [{ id: mealId, name, cuisine, slots, minutes, ahead, steps, portion, least, most, step, items } as MealInfo];
  });
}

type Row = Prisma.DailyTargetGetPayload<object>;
/** `on` and `from` are missing in rows from before they were saved. */
type Saved = { steps: Step[]; notes: string[]; on?: Day; from?: Person };
type Reason = "setup" | "answers" | "review";

const newestRow = (tx: Tx, userId: string, day: Day) => tx.dailyTarget.findFirst({ where: { userId, startsOn: { lte: asDate(day) } }, orderBy: { startsOn: "desc" } });
const firstRow = (tx: Tx, userId: string) => tx.dailyTarget.findFirst({ where: { userId }, orderBy: { startsOn: "asc" } });
const valuesFor = (day: Day, from: Person, { targets, working, notes }: WorkedOut, reason: Reason) => ({ ...targets, reason, working: { steps: working, notes, on: day, from } satisfies Saved });

/** Saves targets that were just decided for a person, from a day on. Earlier days keep the ones they had. */
export async function saveTargets(tx: Tx, userId: string, startsOn: Day, person: Person, workedOut: WorkedOut, reason: Reason) {
  const key = { userId, startsOn: asDate(startsOn) };
  const values = valuesFor(startsOn, person, workedOut, reason);
  await tx.dailyTarget.upsert({ where: { userId_startsOn: key }, create: { ...key, ...values }, update: values });
}

/** Starts the wait for a review again. What was decided is copied as it is, so a weight corrected later still counts. */
export async function keepTargets(tx: Tx, userId: string, today: Day): Promise<boolean> {
  const row = await newestRow(tx, userId, today);
  if (!row) return false;
  const { kcal, protein, carbs, fat, fibre, waterMl, reason, startsOn } = row;
  const saved = row.working as unknown as Saved;
  const values = { kcal, protein, carbs, fat, fibre, waterMl, reason, working: { ...saved, on: saved.on ?? asDay(startsOn) } };
  const key = { userId, startsOn: asDate(today) };
  await tx.dailyTarget.upsert({ where: { userId_startsOn: key }, create: { ...key, ...values }, update: values });
  return true;
}

/** Weigh-ins in day order: the last one on or before `from`, then the later ones up to `to`. */
async function weightsBetween(tx: Tx, userId: string, from: Day, to: Day) {
  const select = { day: true, weightKg: true } as const;
  const before = await tx.measurement.findFirst({ where: { userId, weightKg: { not: null }, day: { lte: asDate(from) } }, orderBy: { day: "desc" }, select });
  const after = await tx.measurement.findMany({ where: { userId, weightKg: { not: null }, day: { gt: asDate(from), lte: asDate(to) } }, orderBy: { day: "asc" }, select });
  return [...(before ? [before] : []), ...after].map(({ day, weightKg }) => ({ day: asDay(day), kg: weightKg! }));
}

/** What a row says, made to fit the weight on `day`. */
async function readRow(tx: Tx, userId: string, row: Row, day: Day, today: Day) {
  const { kcal, protein, carbs, fat, fibre, waterMl, reason } = row;
  const saved = row.working as unknown as Saved;
  const plain = { targets: { kcal, protein, carbs, fat, fibre, waterMl }, working: saved.steps, notes: saved.notes };
  const on = saved.on ?? asDay(row.startsOn);
  const from = saved.from ?? (await loadPerson(tx, userId, today));
  if (!from) return { ...plain, reached: undefined, light: false };
  const profile = await tx.profile.findUnique({ where: { userId }, select: { units: true } });
  // Without the answers it is unknown which weight an old row was worked out from, so its number stays.
  return effectiveTargets({ ...plain, on, from, keep: reason === "review" || !saved.from }, await weightsBetween(tx, userId, on, day > on ? day : on), profile?.units);
}

/** The targets that count on a day. People who set up before the app had food get theirs on the first visit. */
export async function currentTargets(tx: Tx, userId: string, day: Day, today: Day): Promise<(WorkedOut & Fitted) | null> {
  // A day before the first targets uses the first ones.
  let row = (await newestRow(tx, userId, day)) ?? (await firstRow(tx, userId));
  if (!row) {
    const person = await loadPerson(tx, userId, today);
    if (!person) return null;
    // Two screens may load at once. The first one counts.
    await tx.dailyTarget.createMany({ data: [{ userId, startsOn: asDate(today), ...valuesFor(today, person, workOutTargets(person), "setup") }], skipDuplicates: true });
    row = await firstRow(tx, userId);
  }
  return row && readRow(tx, userId, row, day, today);
}

/** The day the wait for the next review began: the last time the person chose, accepted or kept their targets. */
export async function reviewWaitFrom(tx: Tx, userId: string, today: Day): Promise<Day | null> {
  const row = await newestRow(tx, userId, today);
  return row && asDay(row.startsOn);
}
