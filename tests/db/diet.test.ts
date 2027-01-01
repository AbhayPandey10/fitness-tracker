import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MealOption } from "@/features/diet/queries";
import type { Answers } from "@/features/onboarding/steps";
import { seed, testDatabase } from "./setup";

// The app reads DATABASE_URL on first use, so it is pointed at the test database before anything asks for it.
const url = testDatabase();
process.env.DATABASE_URL = url;

/** Who is signed in. Only sign-in and page refreshing are faked; everything else is the real server code. */
const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/session", async () => {
  const { db } = await import("@/lib/db");
  return {
    getUser: async () => ({ id: session.userId }),
    requireUser: async () => ({ id: session.userId, profile: await db().profile.findUniqueOrThrow({ where: { userId: session.userId } }) }),
  };
});

const { db } = await import("@/lib/db");
const { addDays, dayIn } = await import("@/lib/days");
const actions = await import("@/features/diet/actions");
const { getDietDay, getMeal, getOptions, getShopping, getSlot } = await import("@/features/diet/queries");
const { applyAnswers } = await import("@/features/onboarding/apply");
const { GET: exportData } = await import("@/app/api/export/route");

const today = dayIn("Asia/Kolkata");
const yesterday = addDays(today, -1);
const date = (day: string) => new Date(`${day}T00:00:00Z`);

/** Made up: slim with belly fat, V-shape goal, vegetarian without eggs. */
const answers = (change: Partial<Answers> = {}): Answers => ({
  you: { units: "METRIC", age: 19, sex: "MALE", heightCm: 170, weightKg: 58 },
  shape: { physique: "slim_belly", waistCm: null, bodyFatPct: null },
  goal: { goal: "v_taper", priorityGroups: ["shoulders"], targetWeightKg: null },
  level: { experience: "new", activity: "sitting" },
  week: { days: [1, 2, 4, 5], minutes: 45 },
  place: { location: "home", gymDays: [], home: ["band"], gym: [], kg: { band: [25], dumbbells: [], kettlebell: [] } },
  limits: { limitations: [], avoid: [] },
  food: { dietType: "vegetarian", eggs: false, dairy: true, allergies: [], dislikes: [] },
  meals: { cuisines: ["north_indian"], mealsPerDay: 4, cookingMinutes: 30, budget: "low" },
  ...change,
});
const NO_MILK = { food: { dietType: "vegetarian", eggs: true, dairy: false, allergies: ["milk"], dislikes: [] } } satisfies Partial<Answers>;

const people: string[] = [];
const sharedMeals: string[] = [];
async function apply(userId: string, change: Partial<Answers> = {}) {
  const all = answers(change);
  await db().onboardingDraft.upsert({ where: { userId }, create: { userId, answers: all }, update: { answers: all } });
  await applyAnswers(userId, today, all, "restart");
}
async function newPerson(change: Partial<Answers> = {}) {
  const id = `db-test-${randomUUID()}`;
  people.push(id);
  await db().user.create({ data: { id, name: "Test person", email: `${id}@example.com`, profile: { create: {} } } });
  await apply(id, change);
  return id;
}
const signIn = (userId: string) => void (session.userId = userId);
const idOf = (reply: { ok: boolean; id?: string }) => {
  expect(reply).toMatchObject({ ok: true });
  return reply.id!;
};
const dayOf = async (userId: string, day = today) => (await getDietDay(userId, day))!;
const logsAt = async (userId: string, slot: string) => (await dayOf(userId)).slots.find((item) => item.slot.id === slot)!.logs;
const dish = (foodId: string) => ({ name: "Made-up dish", cuisine: "north_indian", slots: ["lunch"], minutes: 5, steps: ["Cook.", "Eat."], portion: "1 bowl", least: 1, most: 2, step: 1, ingredients: { create: [{ position: 0, foodId, grams: 100 }] } });
/** A food only this person has, and a meal made from it. */
async function ownFoodAndMeal(userId: string) {
  signIn(userId);
  idOf(await actions.logFood("dinner", { name: "Made-up barfi", per100: { kcal: 400, protein: 10 } }, 50, today));
  const food = await db().food.findFirstOrThrow({ where: { ownerId: userId } });
  return { food, meal: await db().meal.create({ data: { ...dish(food.id), ownerId: userId } }) };
}

let me = "";
beforeEach(async () => signIn((me = await newPerson())));
afterEach(async () => {
  await db().user.deleteMany({ where: { id: { in: people.splice(0) } } });
  await db().meal.deleteMany({ where: { id: { in: sharedMeals.splice(0) } } });
});
afterAll(() => db().$disconnect());

it("runs on the test database", async () => {
  const [row] = await db().$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
  expect(row!.name).toMatch(/_test$/);
});

describe("logging", () => {
  const carbs = { name: "Jam toast", kcal: 550, protein: 6, carbs: 125, fat: 3, fibre: 4 };
  const protein = (options: MealOption[]) => options.reduce((sum, option) => sum + option.nutrients.protein, 0) / options.length;

  it("makes targets with the plan, and only once when two screens open an older account", async () => {
    expect((await dayOf(me)).targets).toMatchObject({ kcal: 2180, protein: 105 });
    await db().dailyTarget.deleteMany({ where: { userId: me } });
    await Promise.all([dayOf(me), dayOf(me)]);
    expect(await db().dailyTarget.count({ where: { userId: me } })).toBe(1);
  });

  it("counts a double tap once and moves lunch towards protein after a high-carb breakfast", async () => {
    const before = await getOptions(me, today, "lunch");
    const taps = await Promise.all([actions.logQuick("breakfast", carbs, today), actions.logQuick("breakfast", carbs, today)]);
    expect(idOf(taps[0])).toBe(idOf(taps[1]));
    const after = await getOptions(me, today, "lunch");
    expect(after.length).toBeGreaterThanOrEqual(4);
    expect(protein(after)).toBeGreaterThan(protein(before) * 1.1);

    const { meal, scale, nutrients } = after[0]!;
    const many = await Promise.all(Array.from({ length: 5 }, () => actions.logMeal("lunch", meal.id, scale, today)));
    expect(new Set(many.map(idOf)).size).toBe(1);
    expect((await dayOf(me)).eaten.kcal).toBe(550 + nutrients.kcal);
  });

  it("undoes a log, and replaces a skip when something is eaten after all", async () => {
    const id = idOf(await actions.logQuick("lunch", carbs, today));
    idOf(await actions.removeLog(id));
    idOf(await actions.removeLog(id));
    expect(await logsAt(me, "lunch")).toEqual([]);
    expect(idOf(await actions.skipMeal("snack", today))).toBe(idOf(await actions.skipMeal("snack", today)));
    idOf(await actions.logQuick("snack", carbs, today));
    expect((await logsAt(me, "snack")).map((log) => log.status)).toEqual(["eaten"]);
    expect((await actions.skipMeal("snack", today)).ok).toBe(false);
  });

  it("changes how big a meal out was, for that person's meals out only", async () => {
    const out = idOf(await actions.ateOut("dinner", today, { kcal: 800 }));
    idOf(await actions.changeOut(out, 1200));
    const [log] = await logsAt(me, "dinner");
    expect(log).toMatchObject({ status: "out", nutrients: { kcal: 1200 } });
    const { protein, carbs: starch, fat } = log!.nutrients;
    expect(Math.abs(4 * protein + 4 * starch + 9 * fat - 1200)).toBeLessThan(15);
    expect((await actions.changeOut(out, 5001)).ok).toBe(false);
    const typed = idOf(await actions.logQuick("lunch", carbs, today));
    expect((await actions.changeOut(typed, 900)).ok).toBe(false);
    signIn(await newPerson());
    expect((await actions.changeOut(out, 900)).ok).toBe(false);
    expect((await logsAt(me, "dinner"))[0]!.nutrients.kcal).toBe(1200);
  });

  it("puts a removed entry back, still able to change its portion", async () => {
    const { meal } = (await getOptions(me, today, "lunch"))[0]!;
    const id = idOf(await actions.logMeal("lunch", meal.id, 1, today));
    const [before] = await logsAt(me, "lunch");
    idOf(await actions.removeLog(id));
    const back = idOf(await actions.restoreLog(today, "lunch", before!));
    expect(await logsAt(me, "lunch")).toEqual([{ ...before, id: back }]);
    idOf(await actions.changeLog(back, 0.5));
    expect(Math.abs((await logsAt(me, "lunch"))[0]!.nutrients.kcal - before!.nutrients.kcal / 2)).toBeLessThanOrEqual(1);
  });

  it("loses nothing of a tiny amount when a removal is undone", async () => {
    const [cucumber] = await actions.searchFoods("cucumber");
    const reply = await actions.removeLog(idOf(await actions.logFood("lunch", cucumber!.id, 2, today)));
    const { removed } = reply as Extract<typeof reply, { ok: true }>;
    idOf(await actions.changeLog(idOf(await actions.restoreLog(today, "lunch", removed!)), 200));
    expect((await logsAt(me, "lunch"))[0]!.nutrients.kcal).toBe(Math.round(cucumber!.per100.kcal * 2));
  });

  it("restores a meal the person can't have, or can't see, only as plain numbers", async () => {
    const stranger = await newPerson();
    const { meal: theirs } = await ownFoodAndMeal(stranger);
    signIn(me);
    const milky = await db().meal.findFirstOrThrow({ where: { ownerId: null, archivedAt: null, ingredients: { some: { foodId: "paneer" } } } });
    await apply(me, NO_MILK);
    expect((await actions.logMeal("lunch", milky.id, 1, today)).ok).toBe(false);
    for (const mealId of [theirs.id, milky.id]) {
      const id = idOf(await actions.restoreLog(today, "lunch", { status: "eaten", name: "Made up", mealId, amount: 1, nutrients: { kcal: 400, protein: 20, carbs: 40, fat: 15, fibre: 5 } }));
      expect(await db().mealLog.findUniqueOrThrow({ where: { id } })).toMatchObject({ userId: me, mealId: null, kcal: 400 });
      idOf(await actions.removeLog(id));
    }
  });

  it("logs another portion of the same meal, even at once", async () => {
    const { meal } = (await getOptions(me, today, "lunch"))[0]!;
    expect(idOf(await actions.logMeal("lunch", meal.id, 1, today))).not.toBe(idOf(await actions.logMeal("lunch", meal.id, 0.5, today)));
  });

  it("keeps small amounts exact, so changing them loses nothing", async () => {
    const [cucumber] = await actions.searchFoods("cucumber");
    const id = idOf(await actions.logFood("lunch", cucumber!.id, 2, today));
    idOf(await actions.changeLog(id, 200));
    const [log] = await logsAt(me, "lunch");
    expect(log!.nutrients.kcal).toBe(Math.round(cucumber!.per100.kcal * 2));
    expect(log!.nutrients.kcal).toBeGreaterThan(0);
    expect(Number.isInteger((await dayOf(me)).eaten.kcal)).toBe(true);
  });

  it("sends only what a card shows", async () => {
    const options = await getOptions(me, today, "lunch");
    expect(Object.keys(options[0]!.meal).sort()).toEqual(["ahead", "id", "least", "minutes", "most", "name", "portion", "step"]);
    expect(JSON.stringify(options).length).toBeLessThan(3000);
  });

  it("refuses values that make no sense", async () => {
    const { id } = await db().meal.findFirstOrThrow({ where: { ownerId: null, archivedAt: null } });
    const replies = await Promise.all([
      actions.logMeal("brunch", id, 1, today), actions.logMeal("lunch", id, 99, today), actions.logMeal("lunch", id, Number.NaN, today), actions.logMeal("lunch", id, 1, addDays(today, 1)),
      actions.logMeal("lunch", id, 1, "2026-02-31"), actions.logQuick("lunch", { name: "", kcal: 1 }, today), actions.logQuick("lunch", { name: "x", kcal: -1 }, today), actions.logWeight(5, today),
      actions.logQuick("lunch", { name: "Impossible", kcal: 50, protein: 100, carbs: 100 }, today), actions.moreOptions(addDays(today, 1), "lunch", 1), actions.moreOptions("1999-01-01", "lunch", 1),
    ]);
    expect(replies.map((reply) => reply.ok)).toEqual(replies.map(() => false));
    expect(await db().mealLog.count({ where: { userId: me } })).toBe(0);
  });
});

describe("allergies and privacy", () => {
  it("never offers or logs milk to someone allergic to it, even as a favourite or from an old log", async () => {
    signIn((me = await newPerson(NO_MILK)));
    const withMilk = await db().meal.findMany({ where: { ownerId: null, archivedAt: null, ingredients: { some: { food: { allergens: { has: "milk" } } } } } });
    expect(withMilk.length).toBeGreaterThan(20);
    await db().mealMark.createMany({ data: withMilk.map((meal) => ({ userId: me, mealId: meal.id, mark: "favourite" })) });
    await db().mealLog.create({ data: { userId: me, day: date(yesterday), slot: "lunch", status: "eaten", mealId: withMilk[0]!.id, name: "Old", kcal: 500, protein: 20, carbs: 60, fat: 20, fibre: 5 } });
    const ingredients = new Map((await db().meal.findMany({ include: { ingredients: { include: { food: true } } } })).map((meal) => [meal.id, meal.ingredients.map((item) => item.food)]));
    let shown = 0;
    for (const slot of ["breakfast", "lunch", "snack", "dinner"]) for (let page = 0; page < 15; page++) {
      const reply = await actions.moreOptions(today, slot, page);
      if (!reply.ok) throw new Error(reply.message);
      for (const { meal } of reply.options) {
        shown++;
        expect(ingredients.get(meal.id)!.some((food) => food.allergens.includes("milk") || food.origins.some((origin) => ["dairy", "meat", "fish", "shellfish"].includes(origin))), meal.id).toBe(false);
      }
    }
    expect(shown).toBeGreaterThan(200);
    for (const meal of withMilk) expect((await actions.logMeal("lunch", meal.id, 1, today)).ok, meal.id).toBe(false);
    expect((await actions.addToShopping(withMilk[0]!.id, 1)).ok).toBe(false);
    expect(await db().mealLog.count({ where: { userId: me, day: date(today) } })).toBe(0);
  });

  it("says when a food conflicts, but still logs what was really eaten", async () => {
    signIn((me = await newPerson(NO_MILK)));
    const paneer = (await actions.searchFoods("paneer")).find((food) => food.name === "Paneer")!;
    expect(paneer.conflict).toContain("allergic to");
    idOf(await actions.logFood("lunch", paneer.id, 50, today));
  });

  it("keeps one person's food, meals and logs from another", async () => {
    const { food, meal } = await ownFoodAndMeal(me);
    const mine = idOf(await actions.logQuick("lunch", { name: "Mine", kcal: 300 }, today));
    const quick = await db().mealLog.findUniqueOrThrow({ where: { id: mine } });
    expect(await getMeal(me, meal.id)).not.toBeNull();

    const stranger = await newPerson();
    signIn(stranger);
    expect(await getMeal(stranger, meal.id)).toBeNull();
    expect(await actions.searchFoods("barfi")).toEqual([]);
    const tries = [await actions.logFood("lunch", food.id, 50, today), await actions.logMeal("lunch", meal.id, 1, today), await actions.markMeal(meal.id, "favourite"), await actions.addToShopping(meal.id, 1), await actions.changeLog(mine, 2)];
    expect(tries.map((reply) => reply.ok)).toEqual(tries.map(() => false));
    await actions.removeLog(mine);
    expect(await db().mealLog.findUnique({ where: { id: mine } })).toEqual(quick);
    expect((await dayOf(stranger)).eaten.kcal).toBe(0);
    expect(await (await exportData()).text()).not.toContain(me);
  });
});

describe("water, shopping and history", () => {
  it("counts a double tap on the shopping list once, and says when something no longer suits", async () => {
    const meals = await db().meal.findMany({ where: { ownerId: null, archivedAt: null, ingredients: { some: { foodId: "paneer" } } }, take: 1 });
    const { id } = meals[0]!;
    await Promise.all([actions.addToShopping(id, 1), actions.addToShopping(id, 1)]);
    const once = await getShopping(me);
    const grams = await db().mealIngredient.findMany({ where: { mealId: id, foodId: { not: "water" } } });
    expect(once.map((line) => [line.foodId, line.grams]).sort()).toEqual(grams.map((item) => [item.foodId, item.grams]).sort());
    expect(once.every((line) => line.conflict === null)).toBe(true);
    await actions.addToShopping(id, 2);
    expect((await getShopping(me)).find((line) => line.foodId === "paneer")!.grams).toBeCloseTo(3 * grams.find((item) => item.foodId === "paneer")!.grams, 5);
    await apply(me, NO_MILK);
    expect((await getShopping(me)).find((line) => line.foodId === "paneer")!.conflict).toContain("allergic to");
  });

  it("adds up water, also when tapped quickly, and never goes below zero", async () => {
    await Promise.all([250, 250, 250].map((ml) => actions.addWater(ml, today)));
    expect((await dayOf(me)).waterMl).toBe(750);
    await actions.addWater(-3000, today);
    expect((await dayOf(me)).waterMl).toBe(0);
  });

  it("archives a meal removed from the data files, keeps its past logs and leaves people's own things alone", async () => {
    const own = await ownFoodAndMeal(me);
    const food = await db().food.findFirstOrThrow({ where: { ownerId: null, archivedAt: null, origins: { equals: ["plant"] } } });
    const { id } = await db().meal.create({ data: dish(food.id) });
    sharedMeals.push(id);
    idOf(await actions.logMeal("lunch", id, 1, yesterday));
    await actions.addToShopping(id, 1);
    await actions.addToShopping(id, 2);
    expect(await getShopping(me)).toMatchObject([{ foodId: food.id, grams: 300, bought: false }]);
    const before = await dayOf(me, yesterday);

    seed(url);
    expect((await db().meal.findUniqueOrThrow({ where: { id } })).archivedAt).not.toBeNull();
    expect(await dayOf(me, yesterday)).toEqual(before);
    expect((await actions.logMeal("lunch", id, 1, today)).ok).toBe(false);
    expect((await db().meal.findUniqueOrThrow({ where: { id: own.meal.id } })).archivedAt).toBeNull();
    expect((await db().food.findUniqueOrThrow({ where: { id: own.food.id } })).archivedAt).toBeNull();
  });
});

describe("one day", () => {
  it("lists common foods with the person's own habits only, and nothing that conflicts", async () => {
    const stranger = await newPerson();
    signIn(stranger);
    for (const grams of [100, 110, 120]) idOf(await actions.logFood("lunch", "banana", grams, today));
    signIn(me);
    const names = async (slot = "lunch") => (await actions.commonFoods(slot)).map((group) => group.name);
    expect(await names()).not.toContain("You often have");
    // Different weights, because the same one twice within seconds counts as a double tap.
    for (const [index, food] of ["curd", "curd", "roti", "roti", "roti", "apple"].entries()) idOf(await actions.logFood("lunch", food, 100 + index, yesterday));
    for (let times = 0; times < 2; times++) idOf(await actions.logFood("lunch", { name: "Made-up barfi", per100: { kcal: 400 } }, 50 + times, yesterday));
    const [often, ...rest] = await actions.commonFoods("lunch");
    expect([often!.id, often!.foods.map((food) => food.id)]).toEqual(["often", ["roti", "curd"]]);
    expect(often!.foods[0]).toMatchObject({ conflict: null, serving: { grams: 80, text: "2 rotis" }, nutrients: { kcal: 196 } });
    expect(rest.flatMap((group) => group.foods).map((food) => food.id)).not.toContain("roti");

    await apply(me, NO_MILK);
    const all = (await actions.commonFoods("lunch")).flatMap((group) => group.foods).map((food) => food.id);
    expect(all).toContain("roti");
    for (const gone of ["curd", "paneer", "chicken-curry"]) expect(all).not.toContain(gone);
    expect((await names("snack-3"))[1]).toBe("Fruit");
    expect(await actions.commonFoods("made-up")).toEqual([]);
  });

  it("shows the energy that the options are built for, also after a very large breakfast", async () => {
    idOf(await actions.logQuick("breakfast", { name: "Made-up feast", kcal: 2000, protein: 60, carbs: 240, fat: 85, fibre: 20 }, today));
    const { slots, targets } = await dayOf(me);
    const { aim, slot } = slots.find((item) => item.slot.id === "dinner")!;
    expect(aim).toBe(Math.round((targets.kcal * slot.share * 0.6) / 10) * 10);
    const options = await getOptions(me, today, "dinner");
    const mean = options.reduce((sum, option) => sum + option.nutrients.kcal, 0) / options.length;
    expect(Math.abs(mean / aim - 1)).toBeLessThan(0.2);
  });

  it("finds a meal time by name, and none the person doesn't have", async () => {
    expect(await getSlot(me, today, "dinner")).toMatchObject({ id: "dinner", name: "Dinner" });
    expect(await getSlot(me, today, "snack-3")).toBeNull();
    expect(await getSlot(me, today, "made-up")).toBeNull();
  });
});

describe("targets over time", () => {
  /** Twenty days on the same targets while losing half a kilo a week. */
  async function losingWeight() {
    const start = addDays(today, -20);
    await db().measurement.deleteMany({ where: { userId: me } });
    await db().measurement.createMany({ data: [0, 4, 8, 12, 16, 20].map((after) => ({ userId: me, day: date(addDays(start, after)), weightKg: 58 - after / 14 })) });
    const [row] = await db().dailyTarget.findMany({ where: { userId: me } });
    await db().dailyTarget.update({ where: { id: row!.id }, data: { startsOn: date(start), working: { ...(row!.working as object), on: start } } });
  }

  it("asks before changing, and a no keeps it quiet", async () => {
    await losingWeight();
    expect((await dayOf(me)).review?.targets.kcal).toBe(2330);
    idOf({ id: "", ...(await actions.declineReview()) });
    expect(await dayOf(me)).toMatchObject({ review: null, targets: { kcal: 2180 } });
  });

  it("speaks the person's units, and gives the new protein with the energy", async () => {
    await losingWeight();
    await db().profile.update({ where: { userId: me }, data: { units: "IMPERIAL" } });
    const { review } = await dayOf(me);
    expect(review!.message).toContain("1.1\u00a0lb a week");
    await actions.acceptReview();
    expect((await dayOf(me)).targets).toEqual(review!.targets);
  });

  it("changes from today on after a yes, never past days, and keeps it when only taste changes", async () => {
    await losingWeight();
    expect((await actions.acceptReview()).ok).toBe(true);
    expect((await actions.acceptReview()).ok).toBe(false);
    expect((await dayOf(me)).targets.kcal).toBe(2330);
    expect((await dayOf(me, yesterday)).targets.kcal).toBe(2180);
    await apply(me, { food: { ...answers().food, dislikes: ["okra"] } });
    expect((await dayOf(me)).targets.kcal).toBe(2330);
  });

  const kcalNow = async () => (await dayOf(me)).targets.kcal;
  const boy = { you: { ...answers().you, age: 16 } };
  const loser = { you: { ...answers().you, age: 30, weightKg: 75 }, goal: { goal: "fat_loss", priorityGroups: [], targetWeightKg: 70 } } satisfies Partial<Answers>;

  /** Moves everything stored so far into the past, as if it had happened then. */
  async function daysPass(days: number) {
    for (const row of await db().dailyTarget.findMany({ where: { userId: me }, orderBy: { startsOn: "asc" } })) {
      const working = row.working as { on: string };
      await db().dailyTarget.update({ where: { id: row.id }, data: { startsOn: date(addDays(row.startsOn.toISOString().slice(0, 10), -days)), working: { ...working, on: addDays(working.on, -days) } } });
    }
    for (const { id, day } of await db().measurement.findMany({ where: { userId: me }, orderBy: { day: "asc" } })) await db().measurement.update({ where: { id }, data: { day: date(addDays(day.toISOString().slice(0, 10), -days)) } });
  }

  it("puts targets right when a mistyped weight is corrected, whatever happened in between", async () => {
    for (const [who, wrong, right] of [[boy, 158, 58], [loser, 45, 75], [loser, 69, 75]] as const) {
      signIn((me = await newPerson(who)));
      const before = await kcalNow();
      await daysPass(10);
      await actions.logWeight(wrong, today);
      const mistaken = await kcalNow();
      expect(mistaken).not.toBe(before);
      expect(await db().dailyTarget.count({ where: { userId: me } })).toBe(1);
      // A no to a review on a later day, then the correction three weeks after the mistake.
      await daysPass(5);
      expect((await actions.declineReview()).ok).toBe(true);
      expect(await kcalNow()).toBe(mistaken);
      await daysPass(16);
      await actions.logWeight(right, addDays(today, -21));
      expect(await kcalNow()).toBe(before);
      // Days before the corrected weigh-in never moved.
      expect((await dayOf(me, addDays(today, -25))).targets.kcal).toBe(before);
    }
  });

  it("works targets out again when answers were applied on top of a mistyped weight", async () => {
    signIn((me = await newPerson(loser)));
    await daysPass(3);
    const longer = { ...loser, week: { days: [1, 2, 4, 5], minutes: 60 } };
    await actions.logWeight(57, today);
    await apply(me, longer);
    const mistaken = await kcalNow();
    await actions.logWeight(75, today);
    const corrected = await kcalNow();
    expect(corrected).not.toBe(mistaken);
    signIn((me = await newPerson(longer)));
    expect(await kcalNow()).toBe(corrected);
  });

  it("offers no review while the newest weigh-in looks mistyped", async () => {
    signIn((me = await newPerson(boy)));
    await losingWeight();
    await actions.logWeight(156, today);
    const mistaken = await dayOf(me);
    expect(mistaken.review).toBeNull();
    expect((await actions.acceptReview()).ok).toBe(false);
    await actions.logWeight(56, today);
    const corrected = await dayOf(me);
    expect(corrected.targets.kcal).toBeLessThan(mistaken.targets.kcal - 500);
    expect(corrected.review).not.toBeNull();
  });

  it("gets over a weight mistyped at setup when the next weigh-in is right", async () => {
    const before = await kcalNow();
    signIn((me = await newPerson({ you: { ...answers().you, weightKg: 158 } })));
    const mistaken = await kcalNow();
    await daysPass(3);
    await actions.logWeight(58, today);
    expect(await kcalNow()).toBe(before);
    expect((await dayOf(me, yesterday)).targets.kcal).toBe(mistaken);
  });

  it("keeps earlier days when answers change, and reads rows from before answers were saved", async () => {
    signIn((me = await newPerson(loser)));
    const before = await kcalNow();
    await daysPass(3);
    await apply(me, { ...loser, goal: { goal: "muscle", priorityGroups: [], targetWeightKg: null }, level: { experience: "new", activity: "very_active" } });
    expect(await kcalNow()).toBeGreaterThan(before);
    expect((await dayOf(me, yesterday)).targets.kcal).toBe(before);

    signIn((me = await newPerson(loser)));
    const [row] = await db().dailyTarget.findMany({ where: { userId: me } });
    const { steps, notes } = row!.working as { steps: object[]; notes: string[] };
    await db().dailyTarget.update({ where: { id: row!.id }, data: { working: { steps, notes } } });
    expect(await kcalNow()).toBe(before);
    await actions.logWeight(52, today);
    expect(await kcalNow()).toBeGreaterThan(before);
  });

  it("keeps the wait for a review whatever is weighed, also on the day it began", async () => {
    signIn((me = await newPerson(boy)));
    await actions.logWeight(158, today);
    await actions.logWeight(58, today);
    await losingWeight();
    await db().dailyTarget.updateMany({ where: { userId: me }, data: { kcal: 1800, reason: "review" } });
    await actions.logWeight(56.5, today);
    expect(await kcalNow()).toBeGreaterThan(1800);
    expect((await dayOf(me)).review).not.toBeNull();
  });

  it("explains sugar-free foods, and takes them without carbs", async () => {
    const sweets = (carbs?: number) => actions.logFood("dinner", { name: "Made-up sugar-free sweets", per100: { kcal: 240, carbs } }, 20, today);
    expect(await sweets(100)).toMatchObject({ ok: false, message: expect.stringContaining("leave carbs empty") });
    expect((await sweets()).ok).toBe(true);
  });

  it("ends a deficit when the target weight is reached, and says why", async () => {
    signIn((me = await newPerson(loser)));
    const before = await kcalNow();
    await daysPass(3);
    await actions.logWeight(72, today);
    expect(await kcalNow()).toBe(before);
    await actions.logWeight(70, today);
    const after = await dayOf(me);
    expect(after.targets.kcal).toBeGreaterThan(before);
    expect(after.working.find((step) => step.label === "Your daily energy")!.detail).toContain("at your target weight");
  });

  it("leaves targets and weigh-ins alone when only the units change", async () => {
    await losingWeight();
    await actions.acceptReview();
    const weighIns = await db().measurement.findMany({ where: { userId: me } });
    await apply(me, { you: { ...answers().you, units: "IMPERIAL", weightKg: 58.01, heightCm: 169.9 } });
    expect(await kcalNow()).toBe(2330);
    expect(await db().measurement.findMany({ where: { userId: me } })).toEqual(weighIns);
  });

  it("ends a deficit at once when a weigh-in shows someone is underweight", async () => {
    signIn((me = await newPerson({ you: { ...answers().you, age: 30, weightKg: 62 }, goal: { goal: "fat_loss", priorityGroups: [], targetWeightKg: null } })));
    const before = (await dayOf(me)).targets.kcal;
    await daysPass(3);
    expect((await actions.logWeight(52, today)).ok).toBe(true);
    const after = await dayOf(me);
    expect(after.targets.kcal).toBeGreaterThan(before);
    expect(after.weight).toEqual({ kg: 52, day: today });
  });
});

describe("leaving", () => {
  it("exports all food data, then deletes an account that has its own meal, food and exercise", async () => {
    const { meal } = await ownFoodAndMeal(me);
    await actions.addWater(250, today);
    await actions.markMeal(meal.id, "favourite");
    // A meal made from typed-in food can't be checked for allergies, so the list gets a shared one.
    expect((await actions.addToShopping((await getOptions(me, today, "lunch"))[0]!.meal.id, 1)).ok).toBe(true);
    const data = await (await exportData()).json();
    for (const part of ["targets", "foods", "meals", "mealLogs", "mealMarks", "water"]) expect(data[part], part).toHaveLength(1);
    expect(data.shopping.length).toBeGreaterThan(0);

    // Their own exercise is in the plan and in a finished workout.
    const shared = await db().exercise.findFirstOrThrow({ where: { ownerId: null } });
    const exercise = await db().exercise.create({ data: { ...shared, easierId: null, id: `db-test-${randomUUID()}`, ownerId: me } });
    await db().plannedExercise.updateMany({ where: { position: 0, workout: { version: { plan: { userId: me } } } }, data: { exerciseId: exercise.id } });
    const { name, loadType, timed, perSide, low, high } = exercise;
    const now = new Date();
    await db().workoutLog.create({
      data: { id: randomUUID(), userId: me, day: date(today), title: "Made up", location: "home", status: "completed", startedAt: now, editedAt: now, exercises: { create: [{ position: 0, exerciseId: exercise.id, name, loadType, timed, perSide, low, high, targetSets: 1, restSec: 60, inReserve: 2 }] } },
    });
    expect(await db().plannedExercise.count({ where: { exerciseId: exercise.id } })).toBeGreaterThan(0);

    await db().user.delete({ where: { id: me } });
    const left = await Promise.all([
      db().food.count({ where: { ownerId: me } }), db().meal.count({ where: { ownerId: me } }), db().exercise.count({ where: { ownerId: me } }), db().mealLog.count({ where: { userId: me } }),
      db().dailyTarget.count({ where: { userId: me } }), db().shoppingItem.count({ where: { userId: me } }), db().waterLog.count({ where: { userId: me } }), db().workoutLog.count({ where: { userId: me } }),
    ]);
    expect(left).toEqual(left.map(() => 0));
  });
});
