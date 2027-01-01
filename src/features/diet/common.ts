import { foodRefusal } from "./filter";
import { ofGrams } from "./portion";
import type { CommonFood, CommonGroup } from "./queries";
import { rounded } from "./sums";
import { mentions } from "./words";
import type { DietRules, FoodInfo, SlotKind } from "./types";

type GroupId = "dishes" | "breads" | "beans" | "dairy" | "animal" | "vegetables" | "fruit" | "nuts" | "snacks" | "drinks";
/** Food id, usual serving in grams, and that serving in words. */
type Item = [id: string, grams: number, text: string];

/** Foods people log by themselves, in the form they eat them: cooked rice and dal, never dry grains, raw meat, flour or oil. */
export const COMMON: Record<GroupId, { name: string; foods: Item[] }> = {
  dishes: {
    name: "Cooked dishes",
    foods: [
      ["idli-cooked", 90, "2 idlis"], ["dosa-cooked", 90, "1 dosa"], ["poha-cooked", 200, "1 plate"], ["upma-cooked", 200, "1 bowl"], ["porridge-cooked", 250, "1 bowl"], ["khichdi-cooked", 250, "1 bowl"],
      ["vegetable-curry", 150, "1 bowl"], ["paneer-curry", 200, "1 bowl"], ["medu-vada", 90, "2 vadas"], ["pizza-cheese", 214, "2 slices"],
    ],
  },
  breads: {
    name: "Breads, rice and cereal",
    foods: [
      ["roti", 80, "2 rotis"], ["rice-cooked", 160, "1 cup"], ["brown-rice-cooked", 195, "1 cup"], ["paratha", 70, "1 paratha"], ["naan", 90, "1 naan"], ["bread-wholewheat", 64, "2 slices"], ["bread-white", 56, "2 slices"], ["bread-multigrain", 64, "2 slices"],
      ["sourdough-bread", 50, "1 slice"], ["pav", 80, "2 pavs"], ["pita-wholewheat", 60, "1 pita"], ["corn-tortilla", 52, "2 tortillas"], ["bagel", 95, "1 bagel"], ["pasta-cooked", 210, "1 bowl"], ["udon-noodles-cooked", 200, "1 bowl"],
      ["potato-boiled", 140, "1 medium"], ["cornflakes", 30, "1 bowl"], ["muesli", 50, "1 bowl"],
    ],
  },
  beans: {
    name: "Dal, beans and tofu",
    foods: [
      ["dal-cooked", 200, "1 bowl"], ["sambar", 200, "1 bowl"], ["chole-curry", 200, "1 bowl"], ["rajma-curry", 200, "1 bowl"], ["chickpeas-cooked", 120, "half a tin"], ["kidney-beans-cooked", 120, "half a tin"], ["black-beans-cooked", 120, "half a tin"],
      ["lentils-cooked", 150, "1 bowl"], ["baked-beans", 200, "half a tin"], ["moong-sprouts-short", 100, "1 bowl"], ["tofu-firm", 100, "half a block"], ["tempeh", 80, "4 slices"], ["edamame", 80, "1 small bowl"], ["hummus", 60, "4 tablespoons"],
    ],
  },
  dairy: {
    name: "Milk, curd and cheese",
    foods: [
      ["curd", 150, "1 bowl"], ["curd-low-fat", 150, "1 bowl"], ["greek-yogurt", 150, "1 bowl"], ["greek-yogurt-fat-free", 150, "1 bowl"], ["milk-toned", 250, "1 glass"], ["milk-whole", 250, "1 glass"], ["milk-skimmed", 250, "1 glass"],
      ["paneer", 50, "4 cubes"], ["cheddar", 20, "1 slice"], ["processed-cheese", 20, "1 slice"], ["cottage-cheese", 100, "half a cup"], ["soy-milk", 250, "1 glass"], ["oat-milk", 250, "1 glass"], ["almond-milk", 250, "1 glass"], ["soy-yogurt", 150, "1 bowl"],
    ],
  },
  animal: {
    name: "Eggs, fish and meat",
    foods: [
      ["egg-boiled", 100, "2 eggs"], ["omelette", 125, "2-egg omelette"], ["chicken-breast-cooked", 120, "1 medium piece"], ["chicken-curry", 250, "1 bowl"], ["fish-cooked", 120, "1 fillet"], ["salmon-cooked", 120, "1 fillet"],
      ["tuna-canned", 110, "1 tin"], ["sardines-canned", 90, "1 tin"], ["ham", 56, "2 slices"],
    ],
  },
  vegetables: {
    name: "Vegetables",
    foods: [
      ["cucumber", 100, "half a cucumber"], ["tomato", 100, "1 medium"], ["carrot", 60, "1 medium"], ["onion", 50, "half an onion"], ["red-pepper", 60, "half a pepper"], ["cherry-tomato", 80, "1 handful"], ["lettuce", 50, "1 bowl"],
      ["sweetcorn", 80, "1 small bowl"], ["avocado", 75, "half an avocado"],
    ],
  },
  fruit: {
    name: "Fruit",
    foods: [
      ["banana", 120, "1 medium"], ["apple", 180, "1 medium"], ["orange", 130, "1 medium"], ["mango", 200, "1 medium"], ["papaya", 150, "1 bowl"], ["guava", 100, "1 medium"], ["grapes", 100, "1 bowl"], ["watermelon", 200, "1 bowl"], ["pineapple", 150, "1 bowl"],
      ["pomegranate", 100, "1 bowl"], ["pear", 170, "1 medium"], ["kiwi", 70, "1 kiwi"], ["mandarin", 80, "1 medium"], ["strawberries", 100, "1 bowl"], ["blueberries", 100, "1 bowl"], ["dates", 24, "3 dates"], ["raisins", 20, "2 tablespoons"],
    ],
  },
  nuts: {
    name: "Nuts and seeds",
    foods: [
      ["almonds", 12, "10 almonds"], ["peanuts", 30, "1 handful"], ["cashews", 16, "10 cashews"], ["walnuts", 20, "10 halves"], ["pistachios", 20, "1 small handful"], ["mixed-nuts", 30, "1 handful"], ["peanut-butter", 16, "1 tablespoon"],
      ["pumpkin-seeds", 20, "2 tablespoons"], ["sunflower-seeds", 20, "2 tablespoons"],
    ],
  },
  snacks: {
    name: "Snacks and sweets",
    foods: [
      ["roasted-chana", 30, "1 handful"], ["makhana", 25, "1 bowl"], ["popcorn", 20, "1 bowl"], ["samosa", 100, "1 samosa"], ["namkeen", 30, "1 handful"], ["marie-biscuits", 24, "4 biscuits"], ["digestive-biscuits", 30, "2 biscuits"], ["rusk", 20, "2 rusks"],
      ["rice-cakes", 18, "2 cakes"], ["potato-crisps", 30, "1 small pack"], ["tortilla-chips", 28, "1 handful"], ["dark-chocolate", 20, "2 squares"], ["ice-cream", 65, "1 scoop"], ["protein-bar", 60, "1 bar"],
    ],
  },
  drinks: {
    name: "Drinks",
    foods: [
      ["tea-with-milk", 150, "1 cup"], ["tea-with-milk-no-sugar", 150, "1 cup"], ["coffee-with-milk", 150, "1 cup"], ["black-coffee", 200, "1 cup"], ["buttermilk", 250, "1 glass"], ["coconut-water", 250, "1 glass"], ["orange-juice", 250, "1 glass"],
    ],
  },
};
/** What else is in a dish or a mix, so a disliked ingredient is found although the name doesn't say it. Allergies go by the food's own allergen list. */
const INSIDE: Record<string, string> = {
  "poha-cooked": "rice, onion, curry leaves, chilli", "upma-cooked": "onion, carrot, peas, curry leaves, chilli, semolina", "porridge-cooked": "oats", "khichdi-cooked": "rice, dal, lentils", "idli-cooked": "rice, urad dal", "dosa-cooked": "rice, urad dal",
  sambar: "toor dal, lentils, drumstick, carrot, onion, tomato, tamarind, curry leaves, chilli", "dal-cooked": "toor dal, moong dal, lentils, garlic, chilli, tomato, onion", "chole-curry": "onion, tomato, garlic, ginger, chilli", "rajma-curry": "onion, tomato, garlic, ginger, chilli, beans",
  "vegetable-curry": "carrot, onion, tomato, garlic, ginger, chilli", "paneer-curry": "onion, tomato, garlic, ginger, chilli, cream", "chicken-curry": "onion, tomato, garlic, ginger, chilli, yoghurt", "medu-vada": "urad dal, curry leaves, chilli", "pizza-cheese": "tomato, mozzarella, basil, oregano",
  samosa: "peas, chilli, ginger, coriander", omelette: "chilli", "baked-beans": "tomato", buttermilk: "curd, yoghurt",
  "mixed-nuts": "almonds, cashews, walnuts, peanuts", muesli: "oats, raisins, almonds", namkeen: "besan, gram flour, chickpeas, peanuts, chilli", hummus: "chickpeas, tahini, sesame, garlic, lemon",
  "bread-multigrain": "oats, sesame seeds, sunflower seeds, flaxseed", "protein-bar": "whey, peanuts, almonds", "tofu-firm": "soy, soya beans", tempeh: "soy, soya beans", "soy-yogurt": "soy",
};
const ORDER: Record<SlotKind, GroupId[]> = {
  breakfast: ["dishes", "breads", "dairy", "animal", "fruit", "drinks", "nuts", "beans", "vegetables", "snacks"],
  lunch: ["breads", "beans", "dishes", "animal", "vegetables", "dairy", "fruit", "drinks", "nuts", "snacks"],
  dinner: ["breads", "beans", "dishes", "animal", "vegetables", "dairy", "fruit", "drinks", "nuts", "snacks"],
  snack: ["fruit", "snacks", "nuts", "drinks", "dairy", "dishes", "animal", "breads", "beans", "vegetables"],
};
const SERVINGS = new Map(Object.values(COMMON).flatMap(({ foods }) => foods.map(([id, grams, text]) => [id, { grams, text }] as const)));
export const COMMON_IDS = [...SERVINGS.keys()];

/** One log of a single food. Logs keep the food's name, not its id. */
export type FoodLog = { name: string; grams: number };
const MOST_OFTEN = 6;
/** Logged once may be chance. */
const LEAST_TIMES = 2;

/** Common foods in groups that suit the meal time, without anything the person can't or won't eat. `logs` are their own, newest first. */
export function commonGroups(foods: FoodInfo[], rules: DietRules, logs: FoodLog[], kind: SlotKind): CommonGroup[] {
  const suits = (food: FoodInfo) => foodRefusal(food, rules) === null && !rules.dislikes.some((word) => mentions(INSIDE[food.id] ?? "", word));
  const byId = new Map(foods.filter(suits).map((food) => [food.id, food]));
  const show = ({ id, name, per100, unitName, unitGrams }: FoodInfo, serving: CommonFood["serving"]): CommonFood => ({ id, name, per100, unitName, unitGrams, conflict: null, serving, nutrients: rounded(ofGrams(per100, serving.grams)) });

  const times = new Map<string, { count: number; last: number }>();
  for (const { name, grams } of logs) times.set(name, { count: (times.get(name)?.count ?? 0) + 1, last: times.get(name)?.last ?? grams });
  const often = [...byId.values()]
    .flatMap((food) => {
      const logged = times.get(food.name);
      return logged && logged.count >= LEAST_TIMES ? [{ food, ...logged }] : [];
    })
    .sort((a, b) => b.count - a.count || (a.food.name < b.food.name ? -1 : 1))
    .slice(0, MOST_OFTEN);
  const shown = new Set(often.map(({ food }) => food.id));

  const groups: CommonGroup[] = ORDER[kind].map((id) => ({
    id, name: COMMON[id].name, foods: COMMON[id].foods.flatMap(([foodId]) => (byId.has(foodId) && !shown.has(foodId) ? [show(byId.get(foodId)!, SERVINGS.get(foodId)!)] : [])),
  }));
  // A food outside the list has no usual serving, so it offers what the person had last.
  return [{ id: "often", name: "You often have", foods: often.map(({ food, last }) => show(food, SERVINGS.get(food.id) ?? { grams: last, text: "same as last time" })) }, ...groups].filter((group) => group.foods.length);
}
