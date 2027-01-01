import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allowed } from "@/features/diet/filter";
import { parseFoods, parseMeals } from "@/features/diet/parse";
import { nutrientsOf } from "@/features/diet/portion";
import { DAYS_BACK, extraCost, rankMeals } from "@/features/diet/rank";
import { searchFoodList } from "@/features/diet/search";
import { slotsFor } from "@/features/diet/slots";
import { workOutTargets } from "@/features/diet/targets";
import { SLOTS, type Allergen, type DietRules, type Logged, type Nutrients, type Option } from "@/features/diet/types";
import { wordsOf } from "@/features/diet/words";
import { ALLERGIES, CUISINES, DIETS } from "@/features/onboarding/options";
import { addDays } from "@/lib/days";
import { DAY, everything, log, testPerson, testRules } from "./diet-sample";

const read = (file: string) => readFileSync(`prisma/data/${file}`, "utf8");
const foods = parseFoods(read("foods.txt"));
const files = readdirSync("prisma/data/meals").filter((file) => file.endsWith(".txt"));
const meals = files.flatMap((file) => parseMeals(read(`meals/${file}`), foods));
const allergens = Object.keys(ALLERGIES) as Allergen[];
const vegetarian: DietRules = { ...everything, dietType: "vegetarian" };
const vegan: DietRules = { ...everything, dietType: "vegan" };

/** Words that mean an allergen is inside, and the names where they don't. */
const MEANS: [Allergen, RegExp, RegExp?][] = [
  ["milk", /\b(milk|paneer|cheese|cheddar|mozzarella|parmesan|feta|halloumi|ricotta|yoghurt|yogurt|curd|dahi|ghee|butter|cream|whey|khoya|labneh|skyr|kefir|raita|lassi|custard)\b/, /\b(coconut|almond|cashew|soy|soya|oat|rice|plant|vegan) (milk|yoghurt|yogurt|cream|butter|curd)\b|\b(peanut|sunflower|seed|nut|cocoa|apple) butter\b|\bbutter (bean|lettuce|squash)|\bcream of tartar\b|\bbean curd\b/],
  ["egg", /\b(egg|omelette|mayonnaise|mayo)\b/, /\b(without|no|vegan|egg free)\b/],
  ["gluten", /\b(wheat|bread|roti|chapati|naan|paratha|pasta|spaghetti|penne|macaroni|couscous|bulgur|semolina|sooji|rava|barley|rye|seitan|asafoetida|hing|maida|atta|oat|pita|sourdough|bagel)\b/, /\bbuckwheat\b|\b(gluten free|oat milk|corn|besan|ragi|jowar|bajra) ?/],
  ["soy", /\b(soy|soya|soybean|tofu|tempeh|miso|edamame|tamari)\b/],
  ["peanut", /\b(peanut|groundnut|satay)\b/],
  ["tree_nut", /\b(almond|cashew|walnut|pistachio|hazelnut|pecan|macadamia|brazil nut)\b/],
  ["sesame", /\b(sesame|tahini|hummus|houmous|gomasio)\b/],
  ["mustard", /\b(mustard|sarson)\b/],
  ["fish", /\b(fish|salmon|tuna|cod|sardine|mackerel|anchovy|trout|haddock|tilapia|rohu|basa|worcestershire)\b/],
  ["shellfish", /\b(prawn|shrimp|crab|lobster|squid|mussel|clam|oyster|scallop)\b/],
];
/** Names that only sound like the allergen. Each was checked by hand; add to this list only after doing the same. */
const SOUNDS_LIKE: Record<string, string> = {
  "chawal ka atta": "rice flour", "kuttu ka atta": "buckwheat flour", "Maize flour (makki atta), dry": "atta means flour", "makki rava": "coarse maize", "soya paneer": "tofu",
  "Kimchi without fish": "says which one to buy", "Thai curry paste without shrimp or fish": "says which one to buy", "dairy-free butter": "a plant spread",
  "Eggless mayonnaise": "made without egg", mayo: "a short name for the eggless one", "veg mayo": "eggless in India", "Tomato pasta sauce": "for pasta, without any",
  "Sarson ka saag with makki roti and paneer": "maize roti",
};
const missing = (name: string, has: Allergen[]) => MEANS.filter(([allergen, means, except]) => {
  const words = wordsOf(name);
  if (name in SOUNDS_LIKE) return false;
  return means.test(words) && !except?.test(words) && !has.includes(allergen);
}).map(([allergen]) => `${name}: ${allergen}`);

/** Energy that doesn't come from protein, carbs or fat, or can't be used by the body. The numbers are the official ones. */
const OTHER_ENERGY: Record<string, string> = { vinegar: "acetic acid", "vanilla-extract": "alcohol", "cocoa-powder": "mostly fibre, and counted low", "baking-powder": "minerals listed as carbs" };

describe("the food list", () => {
  it("has different names", () => {
    const names = foods.map((food) => wordsOf(food.name));
    expect(names.filter((name, index) => names.indexOf(name) !== index)).toEqual([]);
  });

  it("finds a food by its own name first", () => {
    for (const [query, id] of [["double toned", "milk-double-toned"], ["full cream", "milk-full-cream"], ["processed cheese", "processed-cheese"]] as const) expect(searchFoodList(foods, query)[0]?.id).toBe(id);
  });

  it("lists ready food before ingredients when searching, and still finds the ingredients", () => {
    const ids = (query: string) => searchFoodList(foods, query).slice(0, 20).map((food) => food.id);
    const first: Record<string, string[]> = {
      dal: ["dal-cooked"], rice: ["rice-cooked", "brown-rice-cooked"], roti: ["roti"], milk: ["milk-toned", "milk-whole", "milk-skimmed"], egg: ["egg-boiled"],
      chicken: ["chicken-breast-cooked", "chicken-curry"], curd: ["curd", "curd-low-fat"], oats: ["porridge-cooked"],
    };
    for (const [query, wanted] of Object.entries(first)) expect(ids(query).slice(0, wanted.length), query).toEqual(wanted);
    const ingredients: Record<string, string> = { dal: "toor-dal-dry", rice: "basmati-rice-dry", milk: "milk-powder", egg: "egg", chicken: "chicken-breast", oats: "oats-dry" };
    for (const [query, id] of Object.entries(ingredients)) {
      const found = ids(query);
      expect(found.indexOf(id), query).toBeGreaterThan(found.indexOf(first[query]![0]!));
    }
    // "Dalchini" only starts with the word.
    const dal = searchFoodList(foods, "dal").map((food) => food.id);
    expect(dal.indexOf("cinnamon")).toBeGreaterThan(dal.indexOf("urad-dal-dry"));
    // An exact name wins, and what conflicts still comes last.
    expect([ids("butter")[0], ids("rice flour")[0], ids("dalchini")[0]]).toEqual(["butter", "rice-flour", "cinnamon"]);
    expect(searchFoodList(foods, "dal", (food) => food.id === "dal-cooked").at(-1)!.id).toBe("dal-cooked");
  });

  it("has energy that agrees with protein, carbs, fat and fibre", () => {
    const wrong = foods.filter(({ id, per100: { kcal, protein, carbs, fat, fibre } }) => {
      if (id in OTHER_ENERGY) return false;
      // Fibre gives between 0 and 4 kcal a gram, depending on the food and who worked it out.
      const [low, high] = [protein * 4 + (carbs - fibre) * 4 + fat * 9, protein * 4 + carbs * 4 + fat * 9];
      return kcal < low * 0.85 - 12 || kcal > high * 1.12 + 12;
    });
    expect(wrong.map((food) => `${food.id} ${JSON.stringify(food.per100)}`)).toEqual([]);
  });

  it("always names the allergen of an animal food", () => {
    const pairs = { dairy: "milk", egg: "egg", fish: "fish", shellfish: "shellfish" } as const;
    for (const food of foods) for (const [origin, allergen] of Object.entries(pairs)) if (food.origins.includes(origin as keyof typeof pairs)) expect(food.allergens, food.id).toContain(allergen);
  });

  it("has every allergen its names point to", () => expect(foods.flatMap((food) => [food.name, ...food.aliases].flatMap((name) => missing(name, food.allergens)))).toEqual([]));
});

describe("the meals", () => {
  const inside = (meal: (typeof meals)[number]) => [...new Set(meal.items.flatMap((item) => item.food.allergens))];

  it("are at least 150, across every cuisine, with plenty that are vegetarian, egg-free and vegan", () => {
    expect(meals.length).toBeGreaterThanOrEqual(150);
    for (const cuisine of Object.keys(CUISINES)) expect(meals.filter((meal) => meal.cuisine === cuisine).length, cuisine).toBeGreaterThanOrEqual(8);
    const count = (rules: DietRules) => meals.filter((meal) => allowed(meal, rules)).length;
    expect(count(vegetarian)).toBeGreaterThanOrEqual(80);
    expect(count(testRules)).toBeGreaterThanOrEqual(70);
    expect(count(vegan)).toBeGreaterThanOrEqual(40);
  });

  it("have different ids and names", () => {
    for (const list of [meals.map((meal) => meal.id), meals.map((meal) => wordsOf(meal.name))]) expect(list.filter((item, index) => list.indexOf(item) !== index)).toEqual([]);
  });

  it("have normal portions in range", () => {
    const wrong = meals.filter((meal) => {
      const { kcal } = nutrientsOf(meal, 1);
      const small = kcal >= 100 && kcal <= 350;
      const large = kcal >= 250 && kcal <= 750;
      // A meal for both a snack and a main meal only has to fit one of them.
      return !((meal.slots.includes("snack") && small) || (meal.slots.some((slot) => slot !== "snack") && large));
    });
    expect(wrong.map((meal) => `${meal.id} ${nutrientsOf(meal, 1).kcal}`)).toEqual([]);
  });

  it("warn about G6PD deficiency wherever broad beans are used", () => {
    const beans = meals.filter((meal) => meal.items.some((item) => item.food.id.startsWith("broad-beans")));
    expect(beans.length).toBeGreaterThan(0);
    expect(beans.filter((meal) => !meal.steps.some((step) => step.includes("G6PD"))).map((meal) => meal.id)).toEqual([]);
  });

  it("have every allergen their name points to", () => expect(meals.flatMap((meal) => missing(meal.name, inside(meal)))).toEqual([]));

  it("give at least 4 choices at every meal time for every diet and single allergy", () => {
    const few: string[] = [];
    for (const dietType of Object.keys(DIETS) as DietRules["dietType"][]) for (const allergy of [null, ...allergens]) for (const slot of SLOTS) {
      const count = meals.filter((meal) => meal.slots.includes(slot) && allowed(meal, { ...everything, dietType, allergies: allergy ? [allergy] : [] })).length;
      if (count < 4) few.push(`${dietType}, ${allergy ?? "no"} allergy, ${slot}: ${count}`);
    }
    expect(few).toEqual([]);
  });

  it("count as cheap or dear by what is really in them", () => {
    const having = (food: RegExp, least: number) => meals.filter((meal) => meal.items.some((item) => food.test(item.food.id) && item.grams >= least));
    const dal = having(/dal-dry$/, 40).filter((meal) => having(/rice-dry$/, 40).includes(meal));
    const salmon = having(/^salmon$/, 100);
    expect(dal.length * salmon.length).toBeGreaterThan(0);
    for (const meal of dal) expect(extraCost(meal), meal.id).toBeLessThan(0.7);
    for (const meal of salmon) expect(extraCost(meal), meal.id).toBeGreaterThan(1.7);
  });
});

describe("suggestions from the real meals", () => {
  const { targets } = workOutTargets(testPerson);
  const mean = (options: Option[], value: (nutrients: Nutrients) => number) => options.reduce((sum, option) => sum + value(option.nutrients), 0) / options.length;

  it("shift lunch towards protein after a high-carb, low-protein breakfast, for a week of days", () => {
    for (const rules of [testRules, everything, vegan]) for (let ahead = 0; ahead < 7; ahead++) {
      const day = addDays(DAY, ahead);
      const lunch = (kcal: number, protein: number, carbs: number, fat: number, fibre: number) =>
        rankMeals({ meals, rules, marks: {}, recent: [], targets, logs: [log("breakfast", { kcal, protein, carbs, fat, fibre }, { day })], slots: slotsFor(4), slotId: "lunch", day, today: day, page: 0 });
      const [normal, afterCarbs] = [lunch(545, 26, 73, 17, 8), lunch(550, 6, 125, 3, 4)];
      expect(afterCarbs.map((option) => option.meal.id)).not.toEqual(normal.map((option) => option.meal.id));
      expect(mean(afterCarbs, (item) => item.protein)).toBeGreaterThan(mean(normal, (item) => item.protein) * 1.1);
      expect(mean(afterCarbs, (item) => item.kcal)).toBeGreaterThan(550);
      expect(mean(afterCarbs, (item) => item.kcal)).toBeLessThan(850);
    }
  });

  it("give big eaters with little time enough, every day for four weeks", () => {
    const hungry = { ...testPerson, age: 22, heightCm: 174, weightKg: 63, physique: "slim", goal: "muscle" } as const;
    const large = { ...testPerson, age: 28, heightCm: 185, weightKg: 85, physique: "average", goal: "muscle", activity: "active", trainingDays: 5, minutes: 60 } as const;
    for (const [person, rules] of [[hungry, { ...testRules, eggs: true, budget: "low", cookingMinutes: 10, mealsPerDay: 3 }], [large, { ...testRules, dietType: "vegan", dairy: false, mealsPerDay: 6 }]] as const) {
      const { kcal } = workOutTargets(person).targets;
      const slots = slotsFor(rules.mealsPerDay);
      let logs: Logged[] = [];
      const days: number[] = [];
      for (let ahead = 0; ahead < 28; ahead++) {
        const day = addDays(DAY, ahead);
        const sameDay: Logged[] = [];
        for (const slot of slots) {
          const [top] = rankMeals({ meals, rules, marks: {}, recent: logs.filter((item) => item.day >= addDays(day, -DAYS_BACK)), targets: workOutTargets(person).targets, logs: sameDay, slots, slotId: slot.id, day, today: day, page: 0 });
          sameDay.push(log(slot.id, top!.nutrients, { day, mealId: top!.meal.id }));
        }
        logs = [...logs, ...sameDay];
        days.push(sameDay.reduce((sum, item) => sum + item.nutrients.kcal, 0) / kcal);
      }
      expect(Math.min(...days)).toBeGreaterThan(0.9);
      expect(days.reduce((sum, part) => sum + part, 0) / days.length).toBeGreaterThan(0.97);
      expect(Math.max(...days)).toBeLessThan(1.15);
    }
  }, 60_000);
});
