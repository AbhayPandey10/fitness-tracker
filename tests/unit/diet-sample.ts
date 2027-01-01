import { parseFoods, parseMeals } from "@/features/diet/parse";
import { slotsFor } from "@/features/diet/slots";
import type { Person } from "@/features/diet/targets";
import type { DietRules, Logged, MealInfo, Nutrients } from "@/features/diet/types";

// A small made-up kitchen, so these tests don't depend on the real food list.
export const FOODS_TEXT = `
# id | name | kcal | protein | carbs | fat | fibre | origins | allergens | cost | unit | aliases | source
rice | White rice, dry | 360 | 7 | 80 | 0.6 | 1 | plant | - | 1 | - | chawal | est: made up
lentils | Red lentils, dry | 352 | 24 | 63 | 1 | 11 | plant | - | 1 | - | masoor dal | est: made up
chickpeas | Chickpeas, cooked | 164 | 8.9 | 27 | 2.6 | 7.6 | plant | - | 1 | cup=160 | chole | est: made up
tofu | Firm tofu | 144 | 17 | 3 | 8.700 | 2 | plant | soy | 2 | block=200 | bean curd | est: made up
seitan | Seitan | 150 | 28 | 8 | 1.5 | 1 | plant | gluten, soy | 2 | - | - | est: made up
paneer | Paneer | 296 | 19 | 4 | 23 | 0 | dairy | milk | 2 | cube=15 | cottage cheese | est: made up
skyr | Skyr | 63 | 11 | 4 | 0.2 | 0 | dairy | milk | 2 | cup=200 | - | est: made up
eggs | Eggs | 143 | 12.600 | 0.7 | 9.5 | 0 | egg | egg | 1 | egg=50 | anda | est: made up
salmon | Salmon | 208 | 20 | 0 | 13.4 | 0 | fish | fish | 3 | - | - | est: made up
prawns | Prawns | 85 | 20 | 0 | 0.5 | 0 | shellfish | shellfish | 3 | - | shrimp | est: made up
chicken | Chicken breast | 120 | 22.5 | 0 | 2.6 | 0 | meat | - | 2 | - | - | est: made up
bread | Wholemeal bread | 247 | 13 | 41 | 3.4 | 7 | plant | gluten, milk | 1 | slice=35 | toast | est: made up
oats | Rolled oats | 379 | 13 | 68 | 6.5 | 10 | plant | gluten | 1 | cup=80 | porridge | est: made up
peanut-butter | Peanut butter | 598 | 22 | 22 | 51 | 5 | plant | peanut | 1 | spoon=16 | - | est: made up
almonds | Almonds | 579 | 21 | 22 | 50 | 12.5 | plant | tree_nut | 3 | - | badam | est: made up
tahini | Tahini | 595 | 17 | 21 | 54 | 9 | plant | sesame | 2 | - | - | est: made up
mustard | Mustard | 66 | 4 | 6 | 4 | 4 | plant | mustard | 1 | - | - | est: made up
honey | Honey | 304 | 0.3 | 82 | 0 | 0 | honey | - | 2 | spoon=20 | - | est: made up
banana | Banana | 89 | 1.1 | 23 | 0.3 | 2.6 | plant | - | 1 | banana=120 | - | est: made up
mushrooms | Button mushrooms | 22 | 3 | 3.3 | 0.3 | 1 | plant | - | 2 | - | - | est: made up
vegetables | Mixed vegetables | 40 | 2 | 8 | 0.3 | 3 | plant | - | 1 | - | - | est: made up
oil | Sunflower oil | 884 | 0 | 0 | 100 | 0 | plant | - | 1 | spoon=14 | - | est: made up
salt | Salt | 0 | 0 | 0 | 0 | 0 | - | - | 1 | - | - | est: made up
`;
const bases = { rice: "rice 80", bread: "bread 100", oats: "oats 60", banana: "banana 150" };
const proteins = ["lentils 60", "chickpeas 200", "tofu 200", "seitan 150", "paneer 100", "skyr 300", "eggs 150", "salmon 140", "prawns 180", "chicken 160"];
const cuisines = ["north_indian", "south_indian", "italian", "mexican", "western"];
const block = (id: string, cuisine: string, slots: string, minutes: number, scale: string, items: string) =>
  `id: ${id}\nname: ${id.replaceAll("-", " ")}\ncuisine: ${cuisine}\nslots: ${slots}\nminutes: ${minutes}\nportion: 1 bowl\nscale: ${scale}\nitems: ${items}\nsteps:\n- Cook it.\n- Eat it.\n`;
const extras = ["oil 5", "peanut-butter 16", "almonds 15", "tahini 15", "honey 15", "mustard 10, oil 8", "mushrooms 80, oil 5"];
/** Every base with every protein, plus carb-heavy plates and snacks. */
export const MEALS_TEXT = [
  ...proteins.flatMap((protein, p) => Object.entries(bases).map(([base, item], b) => {
    const slots = base === "oats" || base === "banana" ? "breakfast, snack" : base === "bread" ? "breakfast, lunch" : "lunch, dinner";
    return block(`${protein.split(" ")[0]}-${base}`, cuisines[(p + b) % 5]!, slots, 10 + ((p * 7 + b * 11) % 50), "0.5-2 step 0.25", `${item}, ${protein}, vegetables 100, ${extras[(p + b) % 7]}, salt 2`);
  })),
  // Ordinary plates, with less protein than the ones above.
  ...proteins.flatMap((protein, p) => ["rice 100", "bread 120"].map((item, b) => {
    const [name, grams] = protein.split(" ");
    return block(`small-${name}-${item.split(" ")[0]}`, cuisines[(p + b + 2) % 5]!, "lunch, dinner", 15 + p * 3, "0.5-2 step 0.25", `${item}, ${name} ${Number(grams) / 2}, vegetables 120, oil 10, salt 2`);
  })),
  block("plain-rice", "south_indian", "lunch, dinner", 20, "0.5-2 step 0.5", "rice 130, vegetables 150, oil 10"),
  block("honey-toast", "western", "breakfast, lunch", 5, "0.5-2 step 0.5", "bread 120, honey 60, banana 120"),
  block("banana-oats", "western", "breakfast", 5, "0.5-2 step 0.5", "oats 80, banana 200, honey 30"),
  block("almond-handful", "western", "snack", 1, "0.5-2 step 0.5", "almonds 30, banana 100"),
].join("\n");

export const foods = parseFoods(FOODS_TEXT);
export const meals = parseMeals(MEALS_TEXT, foods);
export const mealOf = (id: string): MealInfo => meals.find((meal) => meal.id === id)!;

/** Made up: slim with belly fat, wants a V-shape, vegetarian without eggs, dairy is fine. */
export const testPerson: Person = { sex: "MALE", age: 19, heightCm: 170, weightKg: 58, physique: "slim_belly", goal: "v_taper", targetWeightKg: null, experience: "new", activity: "sitting", trainingDays: 4, minutes: 45 };
export const testRules: DietRules = { dietType: "vegetarian", eggs: false, dairy: true, allergies: [], dislikes: [], cuisines: ["north_indian", "south_indian"], mealsPerDay: 4, cookingMinutes: 30, budget: "medium" };
export const everything: DietRules = { ...testRules, dietType: "everything", eggs: true };

export const DAY = "2026-12-31";
export const log = (slot: string, nutrients: Partial<Nutrients>, change: Partial<Logged> = {}): Logged => ({ slot, mealId: null, day: DAY, status: "eaten", nutrients: { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0, ...nutrients }, ...change });
export const slots4 = slotsFor(4);
