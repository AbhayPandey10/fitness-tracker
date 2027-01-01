"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { lockUser } from "@/features/plan/save";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { foodRefusal, refusal } from "./filter";
import { exactNutrientsOf, ofGrams, times } from "./portion";
import { getCommonFoods, getOptions, getReview, type CommonGroup, type DayLog, type FoundFood, type MealOption } from "./queries";
import { searchFoodList } from "./search";
import { asDate, currentTargets, keepTargets, loadFoods, loadMeals, loadPerson, loadRules, saveTargets } from "./server";
import { SLOT_IDS, slotsFor } from "./slots";
import { withEnergy } from "./targets";
import type { Nutrients } from "./types";

/** A removed entry with its exact numbers, so putting it back loses nothing. */
export type RemovedLog = Pick<DayLog, "status" | "name" | "mealId" | "amount" | "nutrients">;
export type Reply = { ok: true; id?: string; removed?: RemovedLog } | { ok: false; message: string };
type Amounts = { kcal: number } & Partial<Omit<Nutrients, "kcal">>;
/** A food the person types in, kept for them only. */
export type NewFood = { name: string; per100: Amounts };
export type QuickEntry = { name: string } & Amounts;

/** Two taps this close together are one. */
const DOUBLE_TAP_MS = 10_000;
/** More than anyone needs, and enough to stop a runaway script. */
const MOST_FOODS = 500;
const MOST_LOGS = 40;
const MOST_WATER = 10_000;
/** How far back a day can still be changed. */
const LOOK_BACK = 366;
const WRONG_DAY = "Choose today or a day in the past year.";

const id = z.string().min(1).max(60);
const slotId = z.enum(SLOT_IDS, "Choose a meal time.");
const day = z.iso.date("Choose a day.");
const portions = z.number("Choose a portion.").min(0.25, "Choose a portion from a quarter to 5.").max(5, "Choose a portion from a quarter to 5.");
const weight = z.number("Enter the weight in grams.").min(1, "Enter 1 to 3000 g.").max(3000, "Enter 1 to 3000 g.");
const label = z.string().trim().min(1, "Enter a name.").max(80, "Use a shorter name.");
const amount = (most: number) => z.number("Enter a number.").min(0, "Use zero or more.").max(most, `Enter ${most} or less.`);
/** Protein, carbs and fat can't hold far more energy than stated. Fibre may count for nothing, and labels are rounded. */
const agrees = ({ kcal, protein, carbs, fat, fibre }: Nutrients) => 4 * protein + 4 * Math.max(0, carbs - fibre) + 9 * fat <= kcal * 1.25 + 30;
const DISAGREES = "Protein, carbs and fat hold more energy than that. Check the numbers. For sugar-free foods, leave carbs empty.";
const quick = z.object({ name: label, kcal: amount(5000), protein: amount(500).default(0), carbs: amount(1000).default(0), fat: amount(500).default(0), fibre: amount(200).default(0) }).refine(agrees, DISAGREES);
const newFood = z.object({
  name: label,
  per100: z
    .object({ kcal: amount(902), protein: amount(100).default(0), carbs: amount(100).default(0), fat: amount(100).default(0), fibre: amount(100).default(0) })
    .refine((food) => food.protein + food.carbs + food.fat <= 101, "Protein, carbs and fat can't add up to more than 100 g in 100 g.")
    .refine(agrees, DISAGREES),
}, "Enter the food's name and numbers.");

const no = (message: string): Reply => ({ ok: false, message });
const NO_MEAL = no("That meal isn't available any more.");
const NO_SETUP = no("Finish your setup first.");
const firstProblem = (error: z.ZodError) => error.issues[0]?.message ?? "That didn't look right. Try again.";

type Tx = Prisma.TransactionClient;
/** Checks the values, then runs the work with this person's changes in line, one at a time. */
async function run<T extends z.ZodType>(schema: T, values: unknown, work: (tx: Tx, userId: string, input: z.infer<T>, today: string) => Promise<Reply>): Promise<Reply> {
  const user = await requireUser();
  const input = schema.safeParse(values);
  if (!input.success) return no(firstProblem(input.error));
  const today = dayIn(user.profile.timeZone);
  const chosen = (input.data as { day?: string }).day;
  if (chosen !== undefined && (chosen > today || chosen < addDays(today, -LOOK_BACK))) return no(WRONG_DAY);
  const reply = await db().$transaction(async (tx) => {
    await lockUser(tx, user.id);
    return work(tx, user.id, input.data, today);
  }, { timeout: 20_000 });
  if (reply.ok) revalidatePath("/", "layout");
  return reply;
}

type Entry = { slot: string; day: string; status: "eaten" | "skipped" | "out"; name: string; mealId?: string; amount?: number; nutrients: Nutrients };
/** Adds an entry, unless the same one was added a moment ago. Another portion of the same meal is a new entry. */
async function add(tx: Tx, userId: string, entry: Entry): Promise<Reply> {
  const { slot, status, name, mealId = null, amount = null, nutrients } = entry;
  const now = new Date();
  const place = { userId, day: asDate(entry.day), slot };
  const same = mealId ? { mealId, amount } : { mealId, name, amount, kcal: nutrients.kcal };
  const twin = await tx.mealLog.findFirst({ where: { ...place, ...same, status, createdAt: { gte: new Date(now.getTime() - DOUBLE_TAP_MS) } }, select: { id: true } });
  if (twin) return { ok: true, id: twin.id };
  if ((await tx.mealLog.count({ where: { userId, day: place.day } })) >= MOST_LOGS) return no("That is a lot of entries for one day. Remove one first.");
  // Eating something after all takes the skip away.
  await tx.mealLog.deleteMany({ where: { ...place, status: "skipped" } });
  const saved = await tx.mealLog.create({ data: { ...place, status, name, mealId, amount, ...nutrients, createdAt: now }, select: { id: true } });
  return { ok: true, id: saved.id };
}

/** The next set of meals. `page` 0 is what the screen opened with. */
export async function moreOptions(forDay: string, slot: string, page: number): Promise<{ ok: true; options: MealOption[] } | { ok: false; message: string }> {
  const user = await requireUser();
  const input = z.object({ day, slot: slotId, page: z.number().int().min(0).max(1000) }).safeParse({ day: forDay, slot, page });
  if (!input.success) return { ok: false, message: firstProblem(input.error) };
  const today = dayIn(user.profile.timeZone);
  if (input.data.day > today || input.data.day < addDays(today, -LOOK_BACK)) return { ok: false, message: WRONG_DAY };
  return { ok: true, options: await getOptions(user.id, input.data.day, input.data.slot, input.data.page) };
}

/** Foods to log by weight, best matches first. What doesn't suit the person says so. */
export async function searchFoods(text: string): Promise<FoundFood[]> {
  const user = await requireUser();
  const query = z.string().trim().min(1).max(60).safeParse(text);
  const rules = query.success ? await loadRules(db(), user.id) : null;
  if (!query.success || !rules) return [];
  // What a person typed in has no allergy facts, so nothing is claimed about it.
  const conflict = (food: Awaited<ReturnType<typeof loadFoods>>[number]) => (food.own ? null : foodRefusal(food, { ...rules, dislikes: [] }));
  return searchFoodList(await loadFoods(db(), user.id), query.data, (food) => conflict(food) !== null).slice(0, 20)
    .map((food) => ({ id: food.id, name: food.name, per100: food.per100, unitName: food.unitName, unitGrams: food.unitGrams, conflict: conflict(food) }));
}

/** Everyday foods to choose from at one meal time, in groups. Unlike the search, nothing here conflicts with the person's diet, allergies or dislikes. */
export async function commonFoods(slot: string): Promise<CommonGroup[]> {
  const user = await requireUser();
  const wanted = slotId.safeParse(slot);
  const kind = wanted.success && slotsFor(6).find(({ id: known }) => known === wanted.data)?.kind;
  return kind ? getCommonFoods(user.id, kind) : [];
}

export async function logMeal(slot: string, mealId: string, scale: number, onDay: string): Promise<Reply> {
  return run(z.object({ slot: slotId, mealId: id, scale: portions, day }), { slot, mealId, scale, day: onDay }, async (tx, userId, input) => {
    const [meal] = await loadMeals(tx, userId, input.mealId);
    const rules = await loadRules(tx, userId);
    if (!rules) return NO_SETUP;
    if (!meal) return NO_MEAL;
    const why = refusal(meal, { ...rules, dislikes: [] });
    if (why) return no(`${why}. If you already ate it, add it as a food or a quick entry.`);
    return add(tx, userId, { slot: input.slot, day: input.day, status: "eaten", mealId: meal.id, name: meal.name, amount: input.scale, nutrients: exactNutrientsOf(meal, input.scale) });
  });
}

/** Logs a food by weight: one from the list by its id, or a new one. Anything really eaten can be logged, even if it conflicts. */
export async function logFood(slot: string, food: string | NewFood, grams: number, onDay: string): Promise<Reply> {
  const kind = typeof food === "string" ? z.object({ slot: slotId, food: id, grams: weight, day }) : z.object({ slot: slotId, food: newFood, grams: weight, day });
  return run(kind, { slot, food, grams, day: onDay }, async (tx, userId, input) => {
    let eaten: { name: string; per100: Nutrients };
    if (typeof input.food === "string") {
      const [found] = await loadFoods(tx, userId, input.food);
      if (!found) return no("That food isn't in the list any more.");
      eaten = found;
    } else {
      eaten = input.food;
      const { name, per100 } = eaten;
      const known = await tx.food.findFirst({ where: { ownerId: userId, archivedAt: null, name: { equals: name, mode: "insensitive" }, ...per100 }, select: { id: true } });
      if (!known) {
        if ((await tx.food.count({ where: { ownerId: userId } })) >= MOST_FOODS) return no(`You can add up to ${MOST_FOODS} foods.`);
        await tx.food.create({ data: { ownerId: userId, name, ...per100 } });
      }
    }
    return add(tx, userId, { slot: input.slot, day: input.day, status: "eaten", name: eaten.name, amount: input.grams, nutrients: ofGrams(eaten.per100, input.grams) });
  });
}

export async function logQuick(slot: string, entry: QuickEntry, onDay: string): Promise<Reply> {
  return run(z.object({ slot: slotId, entry: quick, day }), { slot, entry, day: onDay }, (tx, userId, input) => {
    const { name, ...nutrients } = input.entry;
    return add(tx, userId, { slot: input.slot, day: input.day, status: "eaten", name, nutrients });
  });
}

export async function skipMeal(slot: string, onDay: string): Promise<Reply> {
  return run(z.object({ slot: slotId, day }), { slot, day: onDay }, async (tx, userId, input) => {
    const logged = await tx.mealLog.findFirst({ where: { userId, day: asDate(input.day), slot: input.slot } });
    if (logged) return logged.status === "skipped" ? { ok: true, id: logged.id } : no("You already logged something for this meal.");
    return add(tx, userId, { ...input, status: "skipped", name: "Skipped", nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 } });
  });
}

/** Restaurant meals are often larger than the plan, so without a number one counts as a bit more than this meal's share. */
const OUT_SIZE = 1.15;
/** The split of a usual restaurant meal, when only its energy is known. */
const outMeal = (kcal: number): Nutrients => ({ kcal, protein: Math.round((kcal * 0.15) / 4), carbs: Math.round((kcal * 0.47) / 4), fat: Math.round((kcal * 0.38) / 9), fibre: Math.round(kcal * 0.008) });
/** A meal out. Without the energy it is estimated, and the split is that of a usual restaurant meal. */
export async function ateOut(slot: string, onDay: string, details?: { name?: string; kcal?: number }): Promise<Reply> {
  return run(z.object({ slot: slotId, day, name: label.optional(), kcal: amount(5000).optional() }), { slot, day: onDay, name: details?.name?.trim() || undefined, kcal: details?.kcal }, async (tx, userId, input, today) => {
    const rules = await loadRules(tx, userId);
    const current = await currentTargets(tx, userId, input.day, today);
    if (!rules || !current) return NO_SETUP;
    const { share } = [...slotsFor(rules.mealsPerDay), ...slotsFor(6)].find((item) => item.id === input.slot)!;
    const kcal = input.kcal ?? Math.round((current.targets.kcal * share * OUT_SIZE) / 10) * 10;
    return add(tx, userId, { slot: input.slot, day: input.day, status: "out", name: input.name ?? "Ate out", nutrients: outMeal(kcal) });
  });
}

/** A new portion of a meal, or grams of a food. Works from the saved numbers, never the meal as it is now, so history stays what it was. */
export async function changeLog(logId: string, newAmount: number): Promise<Reply> {
  return run(z.object({ id, amount: z.number("Enter an amount.") }), { id: logId, amount: newAmount }, async (tx, userId, input) => {
    const log = await tx.mealLog.findFirst({ where: { id: input.id, userId } });
    if (!log) return no("That entry is no longer there.");
    if (!log.amount) return no("Remove this entry and add it again with new numbers.");
    const checked = (log.mealId ? portions : weight).safeParse(input.amount);
    if (!checked.success) return no(firstProblem(checked.error));
    await tx.mealLog.update({ where: { id: log.id }, data: { amount: checked.data, ...times(log, checked.data / log.amount) } });
    return { ok: true, id: log.id };
  });
}

/** A better guess at how big a meal out was. */
export async function changeOut(logId: string, kcal: number): Promise<Reply> {
  return run(z.object({ id, kcal: amount(5000) }), { id: logId, kcal }, async (tx, userId, input) => {
    const { count } = await tx.mealLog.updateMany({ where: { id: input.id, userId, status: "out" }, data: outMeal(input.kcal) });
    return count ? { ok: true, id: input.id } : no("That entry is no longer there.");
  });
}

/** Puts back an entry that was just removed, with the numbers it had. People can log any food by hand, so this lets them do nothing new. */
export async function restoreLog(onDay: string, slot: string, log: RemovedLog): Promise<Reply> {
  const saved = z.object({
    slot: slotId, day, status: z.enum(["eaten", "skipped", "out"]), name: label, mealId: id.nullable(), amount: z.number().positive().max(3000).nullable(),
    nutrients: z.object({ kcal: amount(30_000), protein: amount(3000), carbs: amount(3000), fat: amount(3000), fibre: amount(3000) }),
  });
  const { status, name, mealId, amount: size, nutrients } = log;
  return run(saved, { slot, day: onDay, status, name, mealId, amount: size, nutrients }, async (tx, userId, input) => {
    const [meal] = input.mealId === null ? [] : await loadMeals(tx, userId, input.mealId);
    const rules = await loadRules(tx, userId);
    if (!rules) return NO_SETUP;
    // A meal that has gone, was never this person's, or conflicts with an allergy comes back as plain numbers.
    const known = !!meal && !refusal(meal, { ...rules, dislikes: [] });
    return add(tx, userId, { ...input, mealId: known ? input.mealId! : undefined, amount: input.mealId === null || known ? (input.amount ?? undefined) : undefined });
  });
}

/** Undo. Doing it twice is fine. */
export async function removeLog(logId: string): Promise<Reply> {
  return run(z.object({ id }), { id: logId }, async (tx, userId, input) => {
    const log = await tx.mealLog.findFirst({ where: { id: input.id, userId } });
    if (!log) return { ok: true, id: input.id };
    await tx.mealLog.deleteMany({ where: { id: log.id, userId } });
    const { status, name, mealId, amount, kcal, protein, carbs, fat, fibre } = log;
    return { ok: true, id: log.id, removed: { status: status as RemovedLog["status"], name, mealId, amount, nutrients: { kcal, protein, carbs, fat, fibre } } };
  });
}

export async function markMeal(mealId: string, mark: "favourite" | "hidden" | "none"): Promise<Reply> {
  return run(z.object({ mealId: id, mark: z.enum(["favourite", "hidden", "none"]) }), { mealId, mark }, async (tx, userId, input) => {
    const key = { userId, mealId: input.mealId };
    if (input.mark === "none") await tx.mealMark.deleteMany({ where: key });
    else {
      if (!(await loadMeals(tx, userId, input.mealId)).length) return NO_MEAL;
      await tx.mealMark.upsert({ where: { userId_mealId: key }, create: { ...key, mark: input.mark }, update: { mark: input.mark } });
    }
    return { ok: true };
  });
}

/** Adds water to the day. A negative amount takes some back, never below zero. */
export async function addWater(ml: number, onDay: string): Promise<Reply> {
  return run(z.object({ ml: z.number().int().min(-3000).max(3000, "Add up to 3 litres at a time."), day }), { ml, day: onDay }, async (tx, userId, input) => {
    const key = { userId, day: asDate(input.day) };
    const before = (await tx.waterLog.findUnique({ where: { userId_day: key } }))?.ml ?? 0;
    const total = Math.max(0, Math.min(MOST_WATER, before + input.ml));
    await tx.waterLog.upsert({ where: { userId_day: key }, create: { ...key, ml: total }, update: { ml: total } });
    return { ok: true };
  });
}

/** Adds a meal's ingredients to the list. Something already bought starts again from this amount. */
export async function addToShopping(mealId: string, scale: number): Promise<Reply> {
  return run(z.object({ mealId: id, scale: portions }), { mealId, scale }, async (tx, userId, input) => {
    const [meal] = await loadMeals(tx, userId, input.mealId);
    const rules = await loadRules(tx, userId);
    if (!meal || !rules) return NO_MEAL;
    const why = refusal(meal, { ...rules, dislikes: [] });
    if (why) return no(`${why}, so it wasn't added.`);
    const have = new Map((await tx.shoppingItem.findMany({ where: { userId } })).map((item) => [item.foodId, item]));
    const items = meal.items.filter(({ food }) => food.id !== "water");
    const addedFor = `${meal.id} ${input.scale}`;
    const now = new Date();
    // Every ingredient was just added for this same portion: the second tap of a double tap.
    if (items.every(({ food }) => have.get(food.id)?.addedFor === addedFor && now.getTime() - have.get(food.id)!.addedAt.getTime() < DOUBLE_TAP_MS)) return { ok: true };
    for (const { food, grams } of items) {
      const old = have.get(food.id);
      const total = grams * input.scale + (old && !old.bought ? old.grams : 0);
      await tx.shoppingItem.upsert({ where: { userId_foodId: { userId, foodId: food.id } }, create: { userId, foodId: food.id, grams: total, addedFor, addedAt: now }, update: { grams: total, bought: false, addedFor, addedAt: now } });
    }
    return { ok: true };
  });
}

export async function tickShopping(foodId: string, bought: boolean): Promise<Reply> {
  return run(z.object({ foodId: id, bought: z.boolean() }), { foodId, bought }, async (tx, userId, input) => {
    const { count } = await tx.shoppingItem.updateMany({ where: { userId, foodId: input.foodId }, data: { bought: input.bought } });
    return count ? { ok: true } : no("That is no longer on your list.");
  });
}

/** Clears the whole list, or only what was bought. */
export async function clearShopping(what: "all" | "bought" = "all"): Promise<Reply> {
  return run(z.object({ what: z.enum(["all", "bought"]) }), { what }, async (tx, userId, input) => {
    await tx.shoppingItem.deleteMany({ where: { userId, ...(input.what === "bought" && { bought: true }) } });
    return { ok: true };
  });
}

/** Saves a weigh-in in kg. Nothing else is stored: targets are fitted to the latest weight whenever they are read. */
export async function logWeight(kg: number, onDay: string): Promise<Reply> {
  return run(z.object({ kg: z.number("Enter your weight.").min(30, "Enter a weight from 30 to 300 kg.").max(300, "Enter a weight from 30 to 300 kg."), day }), { kg, day: onDay }, async (tx, userId, input) => {
    const key = { userId, day: asDate(input.day) };
    await tx.measurement.upsert({ where: { userId_day: key }, create: { ...key, weightKg: input.kg }, update: { weightKg: input.kg } });
    return { ok: true };
  });
}

/** Worked out again here, so only a change the app itself suggests can be accepted. */
export async function acceptReview(): Promise<Reply> {
  return run(z.object({}), {}, async (tx, userId, _input, today) => {
    const review = await getReview(tx, userId, today);
    if (!review) return no("There is no change waiting.");
    const known = await loadPerson(tx, userId, today);
    const current = await currentTargets(tx, userId, today, today);
    if (!known || !current) return NO_SETUP;
    const person = { ...known, reached: current.reached, light: current.light };
    await saveTargets(tx, userId, today, person, withEnergy(person, review.targets.kcal, review.message), "review");
    return { ok: true };
  });
}

/** Keeps what was decided and starts it again from today, so the question waits another two weeks. */
export async function declineReview(): Promise<Reply> {
  return run(z.object({}), {}, async (tx, userId, _input, today) => {
    return (await keepTargets(tx, userId, today)) ? { ok: true } : NO_SETUP;
  });
}
