import { ALLERGIES, CUISINES } from "@/features/onboarding/options";
import { scalesOf } from "./portion";
import { ORIGINS, SLOTS, type Allergen, type FoodInfo, type MealInfo, type Origin, type SlotKind } from "./types";

export type StarterFood = FoodInfo & { source: string };

const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** Foods that come from an animal always carry its allergen, so an allergy can't be missed. */
const MUST_HAVE: Partial<Record<Origin, Allergen>> = { dairy: "milk", egg: "egg", fish: "fish", shellfish: "shellfish" };
const list = (cell: string) => (cell === "-" ? [] : cell.split(",").map((part) => part.trim()).filter(Boolean));

type Fail = (problem: string) => never;
/** Names the line in every message, so a mistake is quick to find and never reaches the database. */
const failAt = (line: number, about: string): Fail => (problem) => {
  throw new Error(`Line ${line}, ${about || "no id"}: ${problem}`);
};
function numberFrom(text: string | undefined, name: string, least: number, most: number, fail: Fail) {
  const value = text?.trim() ? Number(text) : Number.NaN;
  return value >= least && value <= most ? value : fail(`${name} "${text ?? ""}" should be a number from ${least} to ${most}`);
}
function known<T extends string>(values: string[], choices: readonly string[], name: string, fail: Fail) {
  for (const value of values) if (!choices.includes(value)) fail(`unknown ${name} "${value}"`);
  if (new Set(values).size !== values.length) fail(`the same ${name} twice`);
  return values as T[];
}

/** Reads prisma/data/foods.txt. */
export function parseFoods(text: string): StarterFood[] {
  const seen = new Set<string>();
  return text.split(/\r?\n/).flatMap((raw, index) => {
    if (!raw.trim() || raw.trim().startsWith("#")) return [];
    const cells = raw.split("|").map((cell) => cell.trim());
    const [id = "", name = "", kcal, protein, carbs, fat, fibre, origins = "", allergens = "", cost, unit = "", aliases = "", source = ""] = cells;
    const fail = failAt(index + 1, id);
    if (cells.length !== 13) fail(`${cells.length} fields instead of 13`);
    if (!ID.test(id)) fail("the id needs small letters, digits and single hyphens");
    if (seen.has(id)) fail("this id is used twice");
    seen.add(id);
    if (!name) fail("no name");
    if (!/^(fdc:\d+|est: ?\S.*)$/.test(source)) fail(`the source "${source}" should be fdc:<number> or est: <basis>`);
    const per100 = {
      kcal: numberFrom(kcal, "kcal", 0, 902, fail), protein: numberFrom(protein, "protein", 0, 100, fail), carbs: numberFrom(carbs, "carbs", 0, 100, fail),
      fat: numberFrom(fat, "fat", 0, 100, fail), fibre: numberFrom(fibre, "fibre", 0, 100, fail),
    };
    if (per100.protein + per100.carbs + per100.fat > 102) fail("protein, carbs and fat add up to more than 100 g");
    if (per100.fibre > per100.carbs + 0.5) fail("more fibre than carbs, and carbs include fibre");
    const from = known<Origin>(list(origins), ORIGINS, "origin", fail);
    const has = known<Allergen>(list(allergens), Object.keys(ALLERGIES), "allergen", fail);
    if (!from.length && per100.kcal > 0) fail("only things without energy, such as water and salt, can have no origin");
    for (const origin of from) if (MUST_HAVE[origin] && !has.includes(MUST_HAVE[origin])) fail(`${origin} foods need the allergen "${MUST_HAVE[origin]}"`);
    const piece = /^(.+)=([\d.]+)$/.exec(unit);
    if (!piece && unit !== "-") fail(`the unit "${unit}" should look like slice=30, or -`);
    return [{
      id, name, per100, origins: from, allergens: has, aliases: list(aliases), source, cost: numberFrom(cost, "cost", 1, 3, fail),
      unitName: piece?.[1]?.trim() ?? null, unitGrams: piece ? numberFrom(piece[2], "unit grams", 0.1, 2000, fail) : null,
    }];
  });
}

const FIELDS = ["id", "name", "cuisine", "slots", "minutes", "ahead", "portion", "scale", "items", "steps"] as const;
type Field = (typeof FIELDS)[number];
type Line = { number: number; text: string };

/** Meals are separated by empty lines. */
function blocksOf(text: string): [Line, ...Line[]][] {
  const blocks: Line[][] = [[]];
  text.split(/\r?\n/).forEach((line, index) => {
    if (line.trim().startsWith("#")) return;
    if (line.trim()) blocks.at(-1)!.push({ number: index + 1, text: line.trim() });
    else blocks.push([]);
  });
  return blocks.filter((block): block is [Line, ...Line[]] => block.length > 0);
}

/** Reads one file of prisma/data/meals. */
export function parseMeals(text: string, foods: FoodInfo[]): MealInfo[] {
  const byId = new Map(foods.map((food) => [food.id, food]));
  const seen = new Set<string>();
  return blocksOf(text).map((block) => {
    const about = /^id:\s*(.*)$/.exec(block[0].text)?.[1] ?? "";
    const found = new Map<string, { value: string; fail: Fail }>();
    const steps: string[] = [];
    for (const { number, text: line } of block) {
      const fail = failAt(number, about);
      if (/^-( |$)/.test(line)) {
        if (!found.has("steps")) fail('a step before "steps:"');
        steps.push(line.slice(1).trim() || fail("an empty step"));
        continue;
      }
      const [, key = "", value = ""] = /^([a-z]+):\s*(.*)$/.exec(line) ?? [];
      if (!(FIELDS as readonly string[]).includes(key)) fail(`can't read "${line.slice(0, 40)}"`);
      if (found.has(key)) fail(`"${key}" is there twice`);
      if (!value && key !== "steps") fail(`"${key}" is empty`);
      found.set(key, { value, fail });
    }
    const get = (key: Field) => found.get(key) ?? failAt(block[0].number, about)(`"${key}" is missing`);

    const id = get("id");
    if (!ID.test(id.value)) id.fail("the id needs small letters, digits and single hyphens");
    if (seen.has(id.value)) id.fail("this id is used twice");
    seen.add(id.value);
    const cuisine = known<MealInfo["cuisine"]>([get("cuisine").value], Object.keys(CUISINES), "cuisine", get("cuisine").fail)[0]!;
    const slots = known<SlotKind>(list(get("slots").value), SLOTS, "slot", get("slots").fail);
    const scale = get("scale");
    const range = /^([\d.]+)-([\d.]+) step ([\d.]+)$/.exec(scale.value) ?? scale.fail("the scale should look like 0.5-1.5 step 0.5");
    const [least, most, step] = [Number(range[1]), Number(range[2]), Number(range[3])];
    if (!(least >= 0.25 && least <= 1 && most >= 1 && most <= 3 && step > 0)) scale.fail("the scale should go from 0.25 or more, through 1, up to 3");
    const scales = scalesOf({ least, most, step });
    if (!scales.includes(1) || Math.abs(scales.at(-1)! - most) > 0.01) scale.fail("the steps should reach both 1 and the largest portion");
    const { value, fail } = get("items");
    const items = list(value).map((part) => {
      const [, foodId = "", grams] = /^(\S+) ([\d.]+)$/.exec(part) ?? fail(`can't read the item "${part}"`);
      return { food: byId.get(foodId) ?? fail(`"${foodId}" is not in foods.txt`), grams: numberFrom(grams, `grams of ${foodId}`, 0.1, 1500, fail) };
    });
    if (!items.length || new Set(items.map((item) => item.food.id)).size !== items.length) fail("no items, or the same food twice");
    if (steps.length < 2 || steps.length > 6) get("steps").fail(`${steps.length} steps instead of 2 to 6`);
    const ahead = found.get("ahead");
    if (ahead && ahead.value !== "yes") ahead.fail('"ahead" can only be yes. Leave it out otherwise');
    return { id: id.value, name: get("name").value, cuisine, slots, minutes: numberFrom(get("minutes").value, "minutes", 1, 180, get("minutes").fail), ahead: Boolean(ahead), portion: get("portion").value, least, most, step, items, steps };
  });
}
