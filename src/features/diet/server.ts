import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { loadPlanInput } from "@/features/plan/context";
import type { Day } from "@/lib/days";
import { floorKcal, mayLose, workOutTargets, type Person, type Step, type WorkedOut } from "./targets";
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
const toFood = ({ id, name, aliases, kcal, protein, carbs, fat, fibre, origins, allergens, cost, unitName, unitGrams }: FoodRow) =>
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
  return rows.flatMap(({ id: mealId, name, cuisine, slots, minutes, steps, portion, least, most, step, ingredients }) => {
    // A meal with an ingredient that can't be read can't be checked for allergens either.
    if (!ingredients.length || ingredients.some((item) => !byId.has(item.foodId))) return [];
    const items = ingredients.map(({ foodId, grams }) => ({ food: byId.get(foodId)!, grams }));
    return [{ id: mealId, name, cuisine, slots, minutes, steps, portion, least, most, step, items } as MealInfo];
  });
}

/** Saves targets from a day on. Earlier days keep the ones they had. */
export async function saveTargets(tx: Tx, userId: string, startsOn: Day, { targets, working, notes }: WorkedOut, reason: "setup" | "answers" | "review") {
  const values = { ...targets, working: { steps: working, notes }, reason };
  const key = { userId, startsOn: asDate(startsOn) };
  await tx.dailyTarget.upsert({ where: { userId_startsOn: key }, create: { ...key, ...values }, update: values });
}

/** The targets that count on a day. People who set up before the app had food get theirs on the first visit. */
export async function currentTargets(tx: Tx, userId: string, day: Day, today: Day): Promise<(WorkedOut & { startsOn: Day }) | null> {
  // A day before the first targets uses the first ones.
  const first = () => tx.dailyTarget.findFirst({ where: { userId }, orderBy: { startsOn: "asc" } });
  let row = (await tx.dailyTarget.findFirst({ where: { userId, startsOn: { lte: asDate(day) } }, orderBy: { startsOn: "desc" } })) ?? (await first());
  if (!row) {
    const person = await loadPerson(tx, userId, today);
    if (!person) return null;
    const { targets, working, notes } = workOutTargets(person);
    // Two screens may load at once. The first one counts.
    await tx.dailyTarget.createMany({ data: [{ userId, startsOn: asDate(today), ...targets, working: { steps: working, notes }, reason: "setup" }], skipDuplicates: true });
    row = await first();
  }
  if (!row) return null;
  const { kcal, protein, carbs, fat, fibre, waterMl, startsOn } = row;
  const saved = row.working as unknown as { steps: Step[]; notes: string[] };
  return { targets: { kcal, protein, carbs, fat, fibre, waterMl }, working: saved.steps, notes: saved.notes, startsOn: asDay(startsOn) };
}

/** New targets at once, without asking, when the saved ones would be a deficit for someone who must not have one. */
export async function keepSafe(tx: Tx, userId: string, today: Day) {
  const person = await loadPerson(tx, userId, today);
  if (!person || mayLose(person)) return;
  const current = await currentTargets(tx, userId, today, today);
  if (current && current.targets.kcal < floorKcal(person)) await saveTargets(tx, userId, today, workOutTargets(person), "review");
}
