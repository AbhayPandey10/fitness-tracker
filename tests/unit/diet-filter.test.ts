import { describe, expect, it } from "vitest";
import { allowed, foodRefusal, refusal } from "@/features/diet/filter";
import { parseFoods, parseMeals } from "@/features/diet/parse";
import { searchFoodList } from "@/features/diet/search";
import type { Allergen, DietRules, FoodInfo } from "@/features/diet/types";
import { mentions } from "@/features/diet/words";
import { ALLERGIES, DIETS } from "@/features/onboarding/options";
import { everything, foods, FOODS_TEXT, mealOf, meals, MEALS_TEXT, testRules } from "./diet-sample";

const food = (id: string) => foods.find((item) => item.id === id)!;
const no = (id: string, rules: Partial<DietRules>) => foodRefusal(food(id), { ...everything, ...rules });
const allergens = Object.keys(ALLERGIES) as Allergen[];
const diets = Object.keys(DIETS) as DietRules["dietType"][];

describe("diet and allergy filter", () => {
  it("knows what each diet eats", () => {
    const allowedIn = (rules: Partial<DietRules>) => ["tofu", "honey", "paneer", "eggs", "salmon", "prawns", "chicken"].filter((id) => !no(id, rules));
    expect(allowedIn({})).toHaveLength(7);
    expect(allowedIn({ dietType: "pescatarian" })).toEqual(["tofu", "honey", "paneer", "eggs", "salmon", "prawns"]);
    expect(allowedIn({ dietType: "vegetarian" })).toEqual(["tofu", "honey", "paneer", "eggs"]);
    expect(allowedIn(testRules)).toEqual(["tofu", "honey", "paneer"]);
    expect(allowedIn({ dietType: "vegetarian", dairy: false })).toEqual(["tofu", "honey", "eggs"]);
    // Yes to eggs and dairy never overrides vegan.
    expect(allowedIn({ dietType: "vegan", eggs: true, dairy: true })).toEqual(["tofu"]);
  });

  it("never lets a forbidden food through, for any mix of answers", () => {
    let checked = 0;
    for (const dietType of diets) for (const eggs of [true, false]) for (const dairy of [true, false]) for (let mask = 0; mask < 2 ** allergens.length; mask++) {
      const allergies = allergens.filter((_, bit) => mask & (1 << bit));
      const rules = { ...everything, dietType, eggs, dairy, allergies };
      for (const meal of meals) {
        if (!allowed(meal, rules)) continue;
        checked++;
        const origins = new Set(meal.items.flatMap((item) => item.food.origins));
        const inside = new Set(meal.items.flatMap((item) => item.food.allergens));
        const wrong = allergies.some((allergy) => inside.has(allergy)) || (!eggs && origins.has("egg")) || (!dairy && origins.has("dairy"))
          || (dietType !== "everything" && origins.has("meat")) || (["vegetarian", "vegan"].includes(dietType) && (origins.has("fish") || origins.has("shellfish"))) || (dietType === "vegan" && [...origins].some((origin) => origin !== "plant"));
        if (wrong) throw new Error(`${meal.id} got through ${JSON.stringify(rules)}`);
      }
    }
    expect(checked).toBeGreaterThan(10_000);
  }, 60_000);

  it("uses possible allergens for allergies only, not for diets", () => {
    expect(no("bread", { dietType: "vegan", eggs: false, dairy: false })).toBeNull();
    expect(no("bread", { allergies: ["milk"] })).toBe("Contains or may contain milk, which you're allergic to");
  });

  it("refuses an animal food by its origin even when the allergen was left out", () => {
    expect(foodRefusal({ ...food("paneer"), allergens: [] }, { ...everything, allergies: ["milk"] })).toBe("Contains milk, which you're allergic to");
  });

  it("refuses what it can't check", () => {
    const unknown: FoodInfo = { ...food("tofu"), origins: [], allergens: [] };
    expect(foodRefusal(unknown, everything)).toContain("can't be checked");
    expect(foodRefusal(food("salt"), { ...everything, dietType: "vegan" })).toBeNull();
    expect(foodRefusal(food("tofu"), { ...everything, dietType: "something new" as DietRules["dietType"] })).not.toBeNull();
    expect(allowed({ ...mealOf("tofu-rice"), items: [] }, everything)).toBe(false);
  });

  it("leaves out dislikes by whole word, in names and aliases, single or plural", () => {
    for (const word of ["mushroom", "Mushrooms", "button mushroom", " BUTTON  mushrooms "]) expect(no("mushrooms", { dislikes: [word] }), word).toContain("you don't like");
    expect(no("prawns", { dislikes: ["shrimp"] })).not.toBeNull();
    expect(no("paneer", { dislikes: ["cottage cheese"] })).not.toBeNull();
    expect(no("rice", { dislikes: ["ice"] })).toBeNull();
    expect(no("banana", { dislikes: ["", "  ", "!"] })).toBeNull();
    expect(mentions("Tomatoes, tinned", "tomato")).toBe(true);
    expect(mentions("Jalapeño", "jalapenos")).toBe(true);
    expect(mentions("Eggplant", "egg")).toBe(false);
  });

  it("names an allergy before anything else", () => {
    expect(refusal(mealOf("paneer-bread"), { ...testRules, dairy: false, allergies: ["milk"] })).toBe("Contains milk, which you're allergic to");
  });
});

describe("food search", () => {
  const ids = (query: string) => searchFoodList(foods, query).map((item) => item.id);
  it("finds names, aliases and beginnings of words, best first", () => {
    expect(ids("tofu")[0]).toBe("tofu");
    expect(ids("chole")).toEqual(["chickpeas"]);
    expect(ids("cottage che")).toEqual(["paneer"]);
    expect(ids("ice")).toEqual([]);
    expect(ids("  ")).toEqual([]);
  });

  it("puts what clashes with a diet last, but still finds it", () => {
    const before = ids("to");
    const found = searchFoodList(foods, "to", (food) => food.id === before[0]).map((item) => item.id);
    expect(before.length).toBeGreaterThan(1);
    expect(found).toEqual([...before.slice(1), before[0]]);
  });
});

describe("reading the data files", () => {
  const row = "rice | White rice | 360 | 7 | 80 | 0.6 | 1 | plant | - | 1 | cup=185 | chawal, white rice | fdc:123";
  it("reads a food", () => {
    expect(parseFoods(`# note\n\n${row}`)).toEqual([{ id: "rice", name: "White rice", aliases: ["chawal", "white rice"], per100: { kcal: 360, protein: 7, carbs: 80, fat: 0.6, fibre: 1 }, origins: ["plant"], allergens: [], cost: 1, unitName: "cup", unitGrams: 185, source: "fdc:123" }]);
  });
  it.each([
    [row.replace("plant", "plants"), 'unknown origin "plants"'],
    [row.replace("| - |", "| nuts |"), 'unknown allergen "nuts"'],
    [row.replace("plant", "dairy"), 'need the allergen "milk"'],
    [row.replace("plant", "-"), "can have no origin"],
    [row.replace("360", "lots"), "kcal"],
    [row.replace("80", "99"), "more than 100 g"],
    [row.replace("cup=185", "cup"), "slice=30"],
    [row.replace("fdc:123", "the internet"), "source"],
    [row.slice(0, 40), "fields instead of 13"],
    [`${row}\n${row}`, "used twice"],
  ])("names the line of a mistake in a food: %s", (text, problem) => {
    expect(() => parseFoods(`# first line\n${text}`)).toThrow(problem);
    expect(() => parseFoods(`# first line\n${text}`)).toThrow(/^Line [23], rice/);
  });

  const meal = MEALS_TEXT.split("\n\n")[0]!;
  it.each([
    ["cuisine: north_indian", "cuisine: martian", "unknown cuisine"],
    ["slots: lunch, dinner", "slots: brunch", "unknown slot"],
    ["scale: 0.5-2 step 0.25", "scale: 0.5-2", "the scale"],
    ["scale: 0.5-2 step 0.25", "scale: 0.5-2 step 0.4", "reach both 1"],
    ["rice 80", "gravel 80", '"gravel" is not in foods.txt'],
    ["rice 80", "rice", "can't read the item"],
    ["- Eat it.", "", "1 steps instead of 2 to 6"],
    ["minutes: 10", "", '"minutes" is missing'],
    ["portion: 1 bowl", "portoin: 1 bowl", "can't read"],
  ])("names the line of a mistake in a meal: %s", (from, to, problem) => {
    expect(meal).toContain(from);
    const broken = meal.replace(from, to).replace("\n\n", "\n");
    expect(() => parseMeals(broken, foods)).toThrow(problem);
    expect(() => parseMeals(broken, foods)).toThrow(/^Line \d+, lentils-rice/);
  });
  it("needs the sample to be whole", () => expect([foods.length, meals.length]).toEqual([FOODS_TEXT.trim().split("\n").length - 1, 64]));
});
