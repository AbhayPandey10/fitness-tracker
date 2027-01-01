import "server-only";
import { cache } from "react";
import { addDays, dayIn, type Day } from "@/lib/days";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { COMMON_IDS, commonGroups } from "./common";
import { foodRefusal, refusal } from "./filter";
import { DAYS_BACK, rankMeals } from "./rank";
import { aimFor } from "./remaining";
import { reviewTargets } from "./review";
import { asDate, asDay, currentTargets, loadMeals, loadPerson, loadRules, reviewWaitFrom, REVIEW_DAYS, toFood, type Mark } from "./server";
import { nextSlot, slotsFor } from "./slots";
import { addUp, rounded, takeAway } from "./sums";
import type { Step } from "./targets";
import type { FoodInfo, Logged, MealInfo, Nutrients, Option, Slot, SlotKind, Targets } from "./types";

/** One thing logged. `amount` is portions when there is a `mealId`, otherwise grams, or null when unknown. */
export type DayLog = {
  id: string; name: string; status: Logged["status"]; mealId: string | null; amount: number | null; nutrients: Nutrients;
  /** The portions this meal comes in. Meals only. */
  portion: { least: number; most: number; step: number; text: string } | null;
};
export type DietDay = {
  targets: Targets; working: Step[]; notes: string[];
  /** In time order. Several foods can be logged at one meal time. */
  slots: {
    slot: Slot; logs: DayLog[];
    /** The energy to aim for, rounded to 10. For an open meal time it is what the options are built for, for a logged one its normal share. */
    aim: number;
  }[];
  /** `left` is below zero when the person is over. */
  eaten: Nutrients; left: Nutrients; waterMl: number;
  /** The latest weigh-in on or before today. */
  weight: { kg: number; day: Day } | null;
  /** The meal time to open first. On the current day it also looks at the clock. Null when everything is logged. */
  nextSlotId: string | null;
  /** A suggested change to the targets, waiting for a yes or no. Only on the current day. With unchanged targets it is advice to see a doctor. */
  review: { targets: Targets; message: string } | null;
};
/** Only what a card shows, because phones may be on slow data. `getMeal` has the rest. */
export type MealOption = Pick<Option, "scale" | "nutrients" | "reason"> & { meal: Pick<MealInfo, "id" | "name" | "portion" | "minutes" | "ahead" | "least" | "most" | "step">; mark: Mark | null };
/** Why the meal can't be suggested or logged, such as an allergy, or null. */
export type MealView = { meal: MealInfo; mark: Mark | null; refused: string | null };
export type ShoppingLine = { foodId: string; name: string; grams: number; unitName: string | null; unitGrams: number | null; bought: boolean; /** Why it no longer suits the person, such as a new allergy. */ conflict: string | null };
/** A food to log by weight. `conflict` says why it doesn't suit the person. They may still log what they really ate. */
export type FoundFood = Pick<FoodInfo, "id" | "name" | "per100" | "unitName" | "unitGrams"> & { conflict: string | null };
/** A food to choose from a list, with a usual serving such as "2 rotis". `nutrients` are for that serving. */
export type CommonFood = FoundFood & { serving: { grams: number; text: string }; nutrients: Nutrients };
export type CommonGroup = { id: string; name: string; foods: CommonFood[] };

// These are read once for each page, however many parts of it ask. Changes never use them: they read inside their own transaction.
const zoneOf = cache(async (userId: string) => (await db().profile.findUnique({ where: { userId }, select: { timeZone: true } }))?.timeZone);
const rulesOf = cache((userId: string) => loadRules(db(), userId));
const targetsOf = cache((userId: string, day: Day, today: Day) => currentTargets(db(), userId, day, today));
const readLogs = cache(async (userId: string, from: Day, to: Day) => {
  const rows = await db().mealLog.findMany({
    where: { userId, day: { gte: asDate(from), lte: asDate(to) } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { meal: { select: { least: true, most: true, step: true, portion: true } } },
  });
  return rows.map(({ id, slot, day, status, mealId, name, amount, kcal, protein, carbs, fat, fibre, meal }) => ({
    id, slot, day: asDay(day), status: status as Logged["status"], mealId, name, amount, nutrients: { kcal, protein, carbs, fat, fibre },
    portion: meal && { least: meal.least, most: meal.most, step: meal.step, text: meal.portion },
  }));
});

/** Meal times for the day, and any that were logged before the person changed how many meals they eat. */
function slotsWith(mealsPerDay: number, logs: Logged[]): Slot[] {
  const slots = slotsFor(mealsPerDay);
  const all = slotsFor(6);
  return all.flatMap((slot) => slots.find(({ id }) => id === slot.id) ?? (logs.some((log) => log.slot === slot.id) ? [{ ...slot, share: 0 }] : []));
}

/** One of the person's meal times on a day, or null when they don't have it. */
export async function getSlot(userId: string, day: Day, slotId: string): Promise<Slot | null> {
  const [rules, logs] = await Promise.all([rulesOf(userId), readLogs(userId, day, day)]);
  return (rules && slotsWith(rules.mealsPerDay, logs).find(({ id }) => id === slotId)) ?? null;
}

/** Everything the Diet screen needs for one day, or null before setup is finished. */
export async function getDietDay(userId: string, day: Day): Promise<DietDay | null> {
  const timeZone = await zoneOf(userId);
  if (!timeZone) return null;
  const today = dayIn(timeZone);
  const [rules, current, logs, water, weighed] = await Promise.all([
    rulesOf(userId), targetsOf(userId, day, today), readLogs(userId, day, day),
    db().waterLog.findUnique({ where: { userId_day: { userId, day: asDate(day) } } }),
    db().measurement.findFirst({ where: { userId, weightKg: { not: null }, day: { lte: asDate(today) } }, orderBy: { day: "desc" }, select: { day: true, weightKg: true } }),
  ]);
  if (!rules || !current) return null;
  const { targets, working, notes } = current;
  const slots = slotsWith(rules.mealsPerDay, logs);
  const eaten = addUp(logs.map((log) => log.nutrients));
  const hour = day === today ? Number(new Intl.DateTimeFormat("en", { timeZone, hour: "numeric", hourCycle: "h23" }).format(new Date())) : null;
  return {
    targets, working, notes, eaten, left: takeAway(targets, eaten), waterMl: water?.ml ?? 0,
    slots: slots.map((slot) => ({ slot, aim: aimFor(targets, logs, slots, slot), logs: logs.filter((log) => log.slot === slot.id).map(({ id, name, status, mealId, amount, nutrients, portion }) => ({ id, name, status, mealId, amount, nutrients: rounded(nutrients), portion })) })),
    weight: weighed && { kg: weighed.weightKg!, day: asDay(weighed.day) },
    nextSlotId: nextSlot(slots, logs, hour),
    review: day === today ? await getReview(db(), userId, today, current) : null,
  };
}

/** Compares the weight trend since the targets last changed with what was planned. */
export async function getReview(tx: Prisma.TransactionClient, userId: string, today: Day, known?: Awaited<ReturnType<typeof currentTargets>>) {
  const current = known ?? (await currentTargets(tx, userId, today, today));
  const now = await loadPerson(tx, userId, today);
  const since = await reviewWaitFrom(tx, userId, today);
  if (!current || !now || !since || since > addDays(today, -REVIEW_DAYS)) return null;
  const person = { ...now, reached: current.reached, light: current.light };
  const profile = await tx.profile.findUnique({ where: { userId }, select: { units: true } });
  const rows = await tx.measurement.findMany({ where: { userId, weightKg: { not: null }, day: { gte: asDate(since), lte: asDate(today) } }, orderBy: { day: "asc" }, select: { day: true, weightKg: true } });
  return reviewTargets({ weights: rows.map((row) => ({ day: asDay(row.day), kg: row.weightKg! })), targets: current.targets, goal: person.goal, person, today, units: profile?.units });
}

/** Meals to choose from at one meal time. `page` 0 is the best set, 1 the next, starting again after the last. */
export async function getOptions(userId: string, day: Day, slotId: string, page = 0): Promise<MealOption[]> {
  const timeZone = await zoneOf(userId);
  if (!timeZone) return [];
  const today = dayIn(timeZone);
  const [rules, current, sameDay, recent, meals, marks] = await Promise.all([
    rulesOf(userId), targetsOf(userId, day, today), readLogs(userId, day, day), readLogs(userId, addDays(day, -DAYS_BACK), addDays(day, -1)), loadMeals(db(), userId), readMarks(userId),
  ]);
  if (!rules || !current) return [];
  return rankMeals({ meals, rules, marks, recent, targets: current.targets, logs: sameDay, slots: slotsWith(rules.mealsPerDay, sameDay), slotId, day, today, page })
    .map(({ meal: { id, name, portion, minutes, ahead, least, most, step }, scale, nutrients, reason }) => ({ meal: { id, name, portion, minutes, ahead, least, most, step }, scale, nutrients, reason, mark: marks[id] ?? null }));
}

const readMarks = async (userId: string): Promise<Record<string, Mark>> => Object.fromEntries((await db().mealMark.findMany({ where: { userId } })).map((row) => [row.mealId, row.mark as Mark]));

/** One shared meal or the person's own. Null when it doesn't exist or belongs to someone else. */
export async function getMeal(userId: string, id: string): Promise<MealView | null> {
  const [[meal], rules, marks] = await Promise.all([loadMeals(db(), userId, id), rulesOf(userId), readMarks(userId)]);
  return meal && rules ? { meal, mark: marks[id] ?? null, refused: refusal(meal, { ...rules, dislikes: [] }) } : null;
}

/** How far back "You often have" looks. */
const OFTEN_DAYS = 30;
/** Everyday foods to choose from, starting with what this person often has. */
export async function getCommonFoods(userId: string, kind: SlotKind): Promise<CommonGroup[]> {
  const timeZone = await zoneOf(userId);
  if (!timeZone) return [];
  const [rules, rows] = await Promise.all([
    rulesOf(userId),
    db().mealLog.findMany({ where: { userId, status: "eaten", mealId: null, amount: { not: null }, day: { gte: asDate(addDays(dayIn(timeZone), -OFTEN_DAYS)) } }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], select: { name: true, amount: true } }),
  ]);
  if (!rules) return [];
  const logs = rows.map(({ name, amount }) => ({ name, grams: amount! }));
  // Only shared foods: nobody has checked what is in one that a person typed in.
  const foods = await db().food.findMany({ where: { ownerId: null, archivedAt: null, OR: [{ id: { in: COMMON_IDS } }, { name: { in: [...new Set(logs.map((log) => log.name))] } }] } });
  return commonGroups(foods.map(toFood), rules, logs, kind);
}

/** Things still to buy first, then by name. */
export async function getShopping(userId: string): Promise<ShoppingLine[]> {
  const [rows, rules] = await Promise.all([db().shoppingItem.findMany({ where: { userId }, include: { food: true }, orderBy: [{ bought: "asc" }, { food: { name: "asc" } }] }), rulesOf(userId)]);
  return rows.map(({ foodId, grams, bought, food }) => ({
    foodId, name: food.name, grams, unitName: food.unitName, unitGrams: food.unitGrams, bought,
    conflict: rules && food.ownerId === null ? foodRefusal(toFood(food), { ...rules, dislikes: [] }) : null,
  }));
}
