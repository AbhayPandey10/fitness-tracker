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
  slots: Slot[]; slotId: string; day: string;
  /** The person's own current day. Meals that need hours of soaking or chilling are too late for it. */
  today: string;
  page: number;
};
type Ranked = Option & { main: string };

const PER_PAGE = 5;
const FEWEST = 4;
/** Used only when a meal time has fewer than four meals of its own. */
const NEXT_BEST: Record<SlotKind, SlotKind[]> = { breakfast: ["snack"], lunch: ["dinner"], dinner: ["lunch"], snack: ["breakfast"] };
/** Points lost for a meal eaten this many days ago, starting with today. Fit is worth 100. The long tail stops meals coming back in a short circle. */
const EATEN_AGO = [60, 53, 47, 41, 36, 31, 26, 21, 16, 12, 9, 6, 4];
/** How many earlier days count for variety. */
export const DAYS_BACK = EATEN_AGO.length - 1;
/** Meals slower than this many times what the person chose are left out when there are others. */
const TOO_SLOW = 2;
/** Points for a cuisine the person chose. */
const OWN_CUISINE = 20;
/** At least this many meals of a page come from those cuisines, if they score within this many points. */
const OWN_PER_PAGE = 2;
const CLOSE_ENOUGH = 25;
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
export function rankMeals({ meals, rules, marks, recent, targets, logs, slots, slotId, day, today, page }: RankInput): Option[] {
  const slot = slots.find(({ id }) => id === slotId);
  if (!slot) return [];
  const { day: left, slot: want } = remainingFor(targets, logs, slots, slotId);
  const normal = normalFor(targets, slot);
  const safe = meals.filter((meal) => marks[meal.id] !== "hidden" && allowed(meal, rules));
  let choices = safe.filter((meal) => meal.slots.includes(slot.kind));
  if (choices.length < FEWEST) choices = [...choices, ...safe.filter((meal) => !meal.slots.includes(slot.kind) && meal.slots.some((kind) => NEXT_BEST[slot.kind].includes(kind)))];
  /** Leaves meals out only while enough others remain. */
  const prefer = (fits: (meal: MealInfo) => boolean) => {
    const fewer = choices.filter(fits);
    if (fewer.length >= FEWEST) choices = fewer;
  };
  const late = (meal: MealInfo) => meal.ahead && day === today;
  prefer((meal) => !late(meal));
  prefer((meal) => meal.minutes <= rules.cookingMinutes * TOO_SLOW);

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
    if (marks[meal.id] === "favourite") score += 15;
    if (rules.cuisines.includes(meal.cuisine)) score += OWN_CUISINE;
    score -= Math.min(60, Math.max(0, meal.minutes / rules.cookingMinutes - 1) * 60);
    if (late(meal)) score -= 40;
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
        const alike = shown.reduce((sum, other) => sum + (other.main === item.main ? 18 : 0) + (other.meal.cuisine === item.meal.cuisine && !rules.cuisines.includes(item.meal.cuisine) ? 3 : 0), 0);
        if (item.score - alike > best.score) best = { at, score: item.score - alike };
      });
      shown.push(...rest.splice(best.at, 1));
    }
    // Two of the page come from the person's own cuisines, as long as they fit nearly as well as what they replace.
    const own = (item: Ranked) => rules.cuisines.includes(item.meal.cuisine);
    while (shown.filter(own).length < OWN_PER_PAGE) {
      const next = rest.find(own);
      const last = shown.findLast((item) => !own(item));
      if (!next || !last || next.score < last.score - CLOSE_ENOUGH) break;
      rest.splice(rest.indexOf(next), 1, last);
      rest.sort(byScore);
      shown.splice(shown.indexOf(last), 1, next);
    }
  }

  const logged = (id: string) => logs.some((log) => log.slot === id && log.status !== "skipped");
  const planned = slots.filter(({ id }) => logged(id)).reduce((sum, item) => sum + item.share, 0) * targets.kcal;
  const over = targets.kcal - left.kcal > planned + 0.05 * targets.kcal;
  const used = new Set<string>();
  return shown.sort(byScore).map(({ meal, scale, nutrients, score }) => {
    const reasons = reasonsFor({ meal, nutrients, want, normal, left, rules, favourite: marks[meal.id] === "favourite", late: late(meal), over, extra: logged(slotId), isToday: day === today, name: slot.name.toLowerCase() });
    // The same words on every card say nothing, so each kind appears once while something else is true.
    const { kind, text } = reasons.find((reason) => !used.has(reason.kind)) ?? reasons.at(-1)!;
    used.add(kind);
    return { meal, scale, nutrients, reason: text, score };
  });
}

type Facts = {
  meal: MealInfo; nutrients: Nutrients; want: Nutrients; normal: Nutrients; left: Nutrients; rules: DietRules; favourite: boolean; name: string;
  late: boolean;
  /** More was eaten than planned so far. */
  over: boolean;
  /** Something was already logged at this meal time. */
  extra: boolean;
  isToday: boolean;
};
/** Everything true worth saying about a choice, most useful first. The last one always fits. */
function reasonsFor({ meal, nutrients, want, normal, left, rules, favourite, late, over, extra, isToday, name }: Facts): { kind: string; text: string }[] {
  const n = (value: number, unit: string) => `${Math.round(value).toLocaleString("en-GB")}\u00a0${unit}`;
  // Nobody should find out at noon that lunch had to soak overnight, so nothing else is said.
  if (late) return [{ kind: "late", text: "Start the day before" }];
  const list: { kind: string; text: string }[] = [];
  const say = (when: boolean, kind: string, text: string) => when && list.push({ kind, text });
  const rich = (nutrients.protein * 4) / Math.max(1, nutrients.kcal) >= HIGH_PROTEIN && nutrients.protein >= 0.85 * want.protein;
  // Other days have nothing left "today", so they say what the meal itself holds.
  say(rich && (!isToday || left.protein >= 1), "protein", isToday ? `High protein: you have ${n(left.protein, "g")} left today` : `High protein: ${n(nutrients.protein, "g")}`);
  // Someone already over their target is told to eat the next meal as usual, so this would contradict it.
  say(over && left.kcal > 0 && !extra && want.kcal < 0.85 * normal.kcal && nutrients.kcal <= 0.9 * normal.kcal, "lighter", "Lighter, to balance what you've had so far");
  say(left.kcal >= nutrients.kcal && want.kcal > 1.15 * normal.kcal && nutrients.kcal >= 1.1 * normal.kcal, "filling", isToday ? `More filling: you have ${n(left.kcal, "kcal")} left today` : `More filling: ${n(nutrients.kcal, "kcal")}`);
  say(favourite, "favourite", "One of your favourites");
  say(nutrients.fibre >= 5 && nutrients.fibre / Math.max(1, nutrients.kcal) >= 0.02, "fibre", `Plenty of fibre: ${n(nutrients.fibre, "g")}`);
  say(!meal.ahead && meal.minutes <= Math.min(15, rules.cookingMinutes), "quick", `Ready in ${n(meal.minutes, "minutes")}`);
  say(!extra && left.kcal >= nutrients.kcal && Math.abs(nutrients.kcal / Math.max(1, want.kcal) - 1) <= 0.1, "fit", `Fits what is left for ${name}: about ${n(Math.round(want.kcal / 10) * 10, "kcal")}`);
  say(rules.budget === "low" && extraCost(meal) <= 0.3, "cost", "Made from low-cost ingredients");
  say(!extra && Math.abs(nutrients.kcal / normal.kcal - 1) <= 0.15, "normal", `A normal size for ${name}`);
  list.push({ kind: "plain", text: `${n(nutrients.protein, "g")} protein in ${n(nutrients.kcal, "kcal")}` });
  return list;
}
