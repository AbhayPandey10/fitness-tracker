import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { COMMON, COMMON_IDS, commonGroups } from "@/features/diet/common";
import { foodRefusal } from "@/features/diet/filter";
import { parseFoods } from "@/features/diet/parse";
import { SLOTS, type Allergen, type DietRules } from "@/features/diet/types";
import { wordsOf } from "@/features/diet/words";
import { ALLERGIES, DIETS } from "@/features/onboarding/options";
import { everything } from "./diet-sample";

const foods = parseFoods(readFileSync("prisma/data/foods.txt", "utf8"));
const byId = new Map(foods.map((food) => [food.id, food]));
const allergens = Object.keys(ALLERGIES) as Allergen[];
const list = (rules: DietRules, logs: { name: string; grams: number }[] = [], kind: (typeof SLOTS)[number] = "lunch") => commonGroups(foods, rules, logs, kind);
const idsOf = (groups: ReturnType<typeof list>) => groups.flatMap((group) => group.foods.map((food) => food.id));
const items = Object.values(COMMON).flatMap((group) => group.foods);

describe("common foods", () => {
  it("all exist, each once", () => {
    expect(COMMON_IDS.filter((id) => !byId.has(id))).toEqual([]);
    expect(COMMON_IDS).toHaveLength(items.length);
    expect(items.length).toBeGreaterThanOrEqual(90);
    expect(items.length).toBeLessThanOrEqual(130);
    for (const kind of SLOTS) expect(idsOf(list(everything, [], kind)).sort()).toEqual([...COMMON_IDS].sort());
  });

  it("are in the form people eat them", () => {
    // Eaten raw, or dry by nature, whatever the name says.
    const fine = ["cucumber", "tomato", "cherry-tomato", "carrot", "onion", "red-pepper", "lettuce", "moong-sprouts-short", "peanuts", "makhana", "sardines-canned"];
    const wrong = items.filter(([id]) => / (dry|raw|uncooked|flour|powder|oil|batter|paste|ghee|masala|spice) /.test(wordsOf(byId.get(id)!.name).replace(" no oil ", " ")) && !fine.includes(id));
    expect(wrong).toEqual([]);
  });

  it("have sensible servings, whose words agree with the weight of a piece", () => {
    const wrong: string[] = [];
    for (const [id, grams, text] of items) {
      const { per100, unitName, unitGrams } = byId.get(id)!;
      const kcal = (per100.kcal * grams) / 100;
      // Water-like drinks and salad hold next to nothing.
      if (grams < 10 || grams > 250 || kcal > 600 || (kcal < 15 && !["black-coffee", "cucumber", "cherry-tomato", "lettuce"].includes(id))) wrong.push(`${id}: ${grams} g, ${kcal} kcal`);
      const [, count, unit] = /^(\d+) ([a-z]+)$/.exec(text) ?? [];
      const same = unit && unitName && unitGrams && [unitName, `${unitName}s`, `${unitName}es`, unitName.replace(/f$/, "ves")].includes(unit);
      if (same && Number(count) * unitGrams !== grams) wrong.push(`${id}: ${text} is ${Number(count) * unitGrams} g, not ${grams}`);
      if (text === "1 medium" && unitGrams !== grams) wrong.push(`${id}: a medium one is ${unitGrams} g`);
      if (/\d g\b/.test(text)) wrong.push(`${id}: grams in the words`);
    }
    expect(wrong).toEqual([]);
  });

  it("never hold anything that conflicts, for any diet and allergy, also when it was logged often", () => {
    const logs = foods.flatMap(({ name }) => [{ name, grams: 50 }, { name, grams: 60 }]);
    const wrong: string[] = [];
    for (const dietType of Object.keys(DIETS) as DietRules["dietType"][]) for (const eggs of [true, false]) for (const dairy of [true, false]) for (const first of [null, ...allergens]) for (const second of [null, ...allergens]) {
      const rules: DietRules = { ...everything, dietType, eggs, dairy, allergies: [...new Set([first, second])].filter((one) => one !== null) };
      for (const id of [...idsOf(list(rules)), ...idsOf(list(rules, logs))]) if (foodRefusal(byId.get(id)!, rules)) wrong.push(`${id} for ${JSON.stringify(rules)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it("leave a good choice for people who avoid a lot", () => {
    const count = (change: Partial<DietRules>) => idsOf(list({ ...everything, ...change })).length;
    const counts = { vegan: count({ dietType: "vegan", eggs: false, dairy: false }), noDairy: count({ dairy: false, allergies: ["milk"] }), nuts: count({ allergies: ["tree_nut", "peanut"] }), gluten: count({ allergies: ["gluten"] }) };
    for (const [who, many] of Object.entries(counts)) expect(many, who).toBeGreaterThanOrEqual(55);
  });

  it("leave out what someone dislikes, also inside a dish", () => {
    const ids = idsOf(list({ ...everything, dislikes: ["onion", "banana", "drumstick"] }));
    for (const gone of ["banana", "onion", "omelette", "sambar", "chole-curry", "vegetable-curry"]) expect(ids, gone).not.toContain(gone);
    expect(ids).toContain("apple");
  });

  it.each([
    ["almonds", ["mixed-nuts", "muesli", "protein-bar", "almonds"]], ["cashew", ["mixed-nuts", "paneer-curry"]], ["walnuts", ["mixed-nuts"]], ["peanuts", ["mixed-nuts", "namkeen", "poha-cooked", "protein-bar", "peanut-butter"]],
    ["oats", ["muesli", "porridge-cooked", "bread-multigrain"]], ["raisins", ["muesli"]], ["besan", ["namkeen"]], ["chickpeas", ["hummus", "namkeen", "chole-curry", "roasted-chana"]], ["tahini", ["hummus"]], ["garlic", ["hummus", "dal-cooked", "vegetable-curry"]],
    ["urad dal", ["idli-cooked", "dosa-cooked", "medu-vada"]], ["soy", ["tofu-firm", "tempeh", "soy-yogurt", "soy-milk"]], ["curd", ["buttermilk", "chicken-curry"]],
  ])("leave out mixes with %s for someone who dislikes it", (word, gone) => {
    const ids = idsOf(list({ ...everything, dislikes: [word] }));
    expect(gone.filter((id) => ids.includes(id))).toEqual([]);
    expect(ids.length).toBeGreaterThan(80);
  });

  it("start with what the person often has, at most six, and show it once", () => {
    const names = ["roti", "roti", "roti", "curd", "curd", "apple", "oil", "oil", "banana", "banana", "mango", "mango", "egg-boiled", "egg-boiled", "dal-cooked", "dal-cooked"].map((id, index) => ({ name: byId.get(id)!.name, grams: 10 + index }));
    const [often, ...rest] = list(everything, names);
    expect(often).toMatchObject({ id: "often", name: "You often have" });
    expect(often!.foods).toHaveLength(6);
    expect(often!.foods[0]).toMatchObject({ id: "roti", serving: { grams: 80, text: "2 rotis" } });
    // Not in the list itself, so it offers the newest amount.
    expect(often!.foods.find((food) => food.id === "oil")?.serving).toEqual({ grams: 16, text: "same as last time" });
    expect(idsOf(rest).filter((id) => often!.foods.some((food) => food.id === id))).toEqual([]);
    expect(list(everything, [{ name: "Apple", grams: 100 }])[0]!.id).not.toBe("often");
  });

  it("give the nutrients of the serving, and groups that suit the meal time", () => {
    const roti = list(everything).flatMap((group) => group.foods).find((food) => food.id === "roti")!;
    expect(roti.nutrients).toEqual({ kcal: 196, protein: 6.1, carbs: 43.2, fat: 1, fibre: 6.3 });
    expect(SLOTS.map((kind) => list(everything, [], kind)[0]!.id)).toEqual(["dishes", "breads", "fruit", "breads"]);
  });
});
