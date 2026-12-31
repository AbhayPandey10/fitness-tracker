import { addDays } from "@/lib/days";
import { allowed } from "./filter";
import { bestScale, misfit, nutrientsOf } from "./portion";
import { normalFor, remainingFor } from "./remaining";
import type { DietRules, Logged, MealInfo, Nutrients, Option, Slot, SlotKind, Targets } from "./types";

export type RankInput = {
  meals: MealInfo[]; rules: DietRules;
  /** By meal id. */
  marks: Record<string, "favourite" | "hidden">;
  /** Logs of the last days, without this one. */
  recent: Logged[];
  targets: Targets;
  /** Everything logged on this day. */
  logs: Logged[];
  slots: Slot[]; slotId: string; day: string; page: number;
};
type Ranked = Option & { main: string };

const PER_PAGE = 5;
const FEWEST = 4;
/** Used only when a meal time has fewer than four meals of its own. */
const NEXT_BEST: Record<SlotKind, SlotKind[]> = { breakfast: ["snack"], lunch: ["dinner"], dinner: ["lunch"], snack: ["breakfast"] };
/** Points lost for a meal eaten this many days ago. Fit is worth 100. */
const EATEN_AGO = [45, 35, 28, 21, 14, 8];
/** The part of a meal's energy that must come from protein to call it high. */
const HIGH_PROTEIN = 0.2;

/** A number from 0 to 1 that is always the same for the same text. Lets equal meals take turns from day to day. */
function lot(text: string) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index++) hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 32;
}

/** The ingredient that gives most of the protein. Two meals with the same one feel alike. */
function mainFood(meal: MealInfo) {
  let best = { id: "", protein: -1 };
  for (const { food, grams } of meal.items) if (food.per100.protein * grams > best.protein) best = { id: food.id, protein: food.per100.protein * grams };
  return best.id;
}

/** How much dearer than basic ingredients one portion is: 0 for dal and rice, about 1 for paneer, 2 or more for salmon. A spoon of oil or spice doesn't count. */
export const extraCost = (meal: MealInfo) => meal.items.reduce((sum, { food, grams }) => sum + (grams < 10 ? 0 : (Math.min(grams, 150) * (food.cost - 1)) / 100), 0);

const byScore = (a: Ranked, b: Ranked) => b.score - a.score || (a.meal.id < b.meal.id ? -1 : 1);

/** 4 to 6 meals for one meal time, best first, or fewer when fewer are allowed. Allergies and diet are checked before anything is scored. */
export function rankMeals({ meals, rules, marks, recent, targets, logs, slots, slotId, day, page }: RankInput): Option[] {
  const slot = slots.find(({ id }) => id === slotId);
  if (!slot) return [];
  const { day: left, slot: want } = remainingFor(targets, logs, slots, slotId);
  const normal = normalFor(targets, slot);
  const safe = meals.filter((meal) => marks[meal.id] !== "hidden" && allowed(meal, rules));
  let choices = safe.filter((meal) => meal.slots.includes(slot.kind));
  if (choices.length < FEWEST) choices = [...choices, ...safe.filter((meal) => !meal.slots.includes(slot.kind) && meal.slots.some((kind) => NEXT_BEST[slot.kind].includes(kind)))];

  const daysAgo = new Map<string, number>();
  for (const log of [...recent, ...logs]) {
    if (!log.mealId || log.status !== "eaten") continue;
    const ago = EATEN_AGO.findIndex((_, index) => log.day === addDays(day, -index));
    if (ago >= 0) daysAgo.set(log.mealId, Math.min(ago, daysAgo.get(log.mealId) ?? ago));
  }
  const mains = new Map(meals.map((meal) => [meal.id, mainFood(meal)]));
  const lately = new Set([...daysAgo].filter(([, ago]) => ago <= 2).map(([id]) => mains.get(id)));

  const pool: Ranked[] = choices.map((meal) => {
    const scale = bestScale(meal, want);
    const nutrients = nutrientsOf(meal, scale);
    const main = mains.get(meal.id)!;
    const eaten = daysAgo.get(meal.id);
    const extra = extraCost(meal);
    let score = 100 * (1 - misfit(nutrients, want));
    if (eaten !== undefined) score -= EATEN_AGO[eaten]!;
    else if (lately.has(main)) score -= 5;
    if (marks[meal.id] === "favourite") score += 10;
    if (rules.cuisines.includes(meal.cuisine)) score += 8;
    score -= Math.min(20, Math.max(0, (meal.minutes / rules.cookingMinutes - 1) * 20));
    if (rules.budget === "low") score -= Math.min(20, extra * 8);
    if (rules.budget === "medium") score -= Math.min(15, Math.max(0, extra - 1.5) * 8);
    if (!meal.slots.includes(slot.kind)) score -= 15;
    score += 4 * lot(`${day} ${slotId} ${meal.id}`);
    return { meal, scale, nutrients, reason: "", score: Math.round(score * 10) / 10, main };
  }).sort(byScore);
  if (!pool.length) return [];

  const size = pool.length === PER_PAGE + 1 ? PER_PAGE + 1 : Math.min(PER_PAGE, pool.length);
  const pages = Math.ceil(pool.length / size);
  const wanted = ((Math.trunc(page) % pages) + pages) % pages;
  // Pages are picked in turn, so nothing is shown twice before everything was shown once.
  const rest = [...pool];
  let shown: Ranked[] = [];
  for (let index = 0; index <= wanted; index++) {
    // A short last page is filled up with the best meals again.
    if (rest.length < size) rest.push(...pool.filter((item) => !rest.includes(item)).slice(0, size - rest.length));
    shown = [];
    while (shown.length < size) {
      let best = { at: 0, score: -Infinity };
      rest.forEach((item, at) => {
        const alike = shown.reduce((sum, other) => sum + (other.main === item.main ? 18 : 0) + (other.meal.cuisine === item.meal.cuisine ? 3 : 0), 0);
        if (item.score - alike > best.score) best = { at, score: item.score - alike };
      });
      shown.push(...rest.splice(best.at, 1));
    }
  }

  const used = new Map<string, number>();
  return shown.sort(byScore).map(({ meal, scale, nutrients, score }) => {
    const reasons = reasonsFor({ meal, nutrients, want, normal, left, rules, favourite: marks[meal.id] === "favourite", name: slot.name.toLowerCase() });
    // The same words on every card say nothing, so each kind appears at most twice.
    const { kind, text } = reasons.find((reason) => (used.get(reason.kind) ?? 0) < 2) ?? reasons.at(-1)!;
    used.set(kind, (used.get(kind) ?? 0) + 1);
    return { meal, scale, nutrients, reason: text, score };
  });
}

type Facts = { meal: MealInfo; nutrients: Nutrients; want: Nutrients; normal: Nutrients; left: Nutrients; rules: DietRules; favourite: boolean; name: string };
/** Everything true worth saying about a choice, most useful first. The last one always fits. */
function reasonsFor({ meal, nutrients, want, normal, left, rules, favourite, name }: Facts): { kind: string; text: string }[] {
  const n = (value: number) => Math.round(value).toLocaleString("en-GB");
  const list: { kind: string; text: string }[] = [];
  const say = (when: boolean, kind: string, text: string) => when && list.push({ kind, text });
  const rich = (nutrients.protein * 4) / Math.max(1, nutrients.kcal) >= HIGH_PROTEIN && nutrients.protein >= 0.85 * want.protein;
  say(rich && left.protein >= 1, "protein", `High protein: you have ${n(left.protein)} g left today`);
  say(want.kcal < 0.85 * normal.kcal && nutrients.kcal <= 0.9 * normal.kcal, "lighter", "Lighter, to balance what you've had so far");
  say(want.kcal > 1.15 * normal.kcal && nutrients.kcal >= 1.1 * normal.kcal, "filling", `More filling: you have ${n(left.kcal)} kcal left today`);
  say(favourite, "favourite", "One of your favourites");
  say(nutrients.fibre >= 5 && nutrients.fibre / Math.max(1, nutrients.kcal) >= 0.02, "fibre", `Plenty of fibre: ${n(nutrients.fibre)} g`);
  say(meal.minutes <= Math.min(15, rules.cookingMinutes), "quick", `Ready in ${meal.minutes} minutes`);
  say(Math.abs(nutrients.kcal / Math.max(1, want.kcal) - 1) <= 0.1, "fit", `Fits what is left for ${name}: about ${n(want.kcal)} kcal`);
  say(rules.budget === "low" && extraCost(meal) <= 0.3, "cost", "Made from low-cost ingredients");
  list.push({ kind: "plain", text: `${n(nutrients.protein)} g protein in ${n(nutrients.kcal)} kcal` });
  return list;
}
