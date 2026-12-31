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
const { getDietDay, getMeal, getOptions, getShopping } = await import("@/features/diet/queries");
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

  it("refuses values that make no sense", async () => {
    const { id } = await db().meal.findFirstOrThrow({ where: { ownerId: null, archivedAt: null } });
    const replies = await Promise.all([
      actions.logMeal("brunch", id, 1, today), actions.logMeal("lunch", id, 99, today), actions.logMeal("lunch", id, Number.NaN, today), actions.logMeal("lunch", id, 1, addDays(today, 1)),
      actions.logMeal("lunch", id, 1, "2026-02-31"), actions.logQuick("lunch", { name: "", kcal: 1 }, today), actions.logQuick("lunch", { name: "x", kcal: -1 }, today), actions.logWeight(5, today),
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
    let shown = 0;
    for (const slot of ["breakfast", "lunch", "snack", "dinner"]) for (let page = 0; page < 15; page++) {
      const reply = await actions.moreOptions(today, slot, page);
      if (!reply.ok) throw new Error(reply.message);
      for (const { meal } of reply.options) {
        shown++;
        expect(meal.items.some(({ food }) => food.allergens.includes("milk") || food.origins.some((origin) => ["dairy", "meat", "fish", "shellfish"].includes(origin))), meal.id).toBe(false);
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

describe("targets over time", () => {
  /** Twenty days on the same targets while losing half a kilo a week. */
  async function losingWeight() {
    const start = addDays(today, -20);
    await db().measurement.deleteMany({ where: { userId: me } });
    await db().measurement.createMany({ data: [0, 4, 8, 12, 16, 20].map((after) => ({ userId: me, day: date(addDays(start, after)), weightKg: 58 - after / 14 })) });
    await db().dailyTarget.updateMany({ where: { userId: me }, data: { startsOn: date(start) } });
  }

  it("asks before changing, and a no keeps it quiet", async () => {
    await losingWeight();
    expect((await dayOf(me)).review?.targets.kcal).toBe(2330);
    idOf({ id: "", ...(await actions.declineReview()) });
    expect(await dayOf(me)).toMatchObject({ review: null, targets: { kcal: 2180 } });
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

  it("ends a deficit at once when a weigh-in shows someone is underweight", async () => {
    signIn((me = await newPerson({ you: { ...answers().you, age: 30, weightKg: 62 }, goal: { goal: "fat_loss", priorityGroups: [], targetWeightKg: null } })));
    const before = (await dayOf(me)).targets.kcal;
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
