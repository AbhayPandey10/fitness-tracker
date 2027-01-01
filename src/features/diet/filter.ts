import { ALLERGIES } from "@/features/onboarding/options";
import type { Allergen, DietRules, FoodInfo, MealInfo, Origin } from "./types";
import { mentions } from "./words";

/** What each diet may eat. Eggs and dairy also need their own yes. */
const MAY_EAT: Record<DietRules["dietType"], readonly Origin[]> = {
  everything: ["plant", "dairy", "egg", "fish", "shellfish", "meat", "honey"],
  pescatarian: ["plant", "dairy", "egg", "fish", "shellfish", "honey"],
  vegetarian: ["plant", "dairy", "egg", "honey"],
  vegan: ["plant"],
};
/** Foods from these always have the allergen, whether or not it was listed. */
const ALWAYS_HAS: Partial<Record<Origin, Allergen>> = { dairy: "milk", egg: "egg", fish: "fish", shellfish: "shellfish" };

/**
 * Why this food can't be suggested to this person, in plain words, or null when it can.
 * Allergens include what shop versions often have, so they are only used for allergies. Diets go by what a food is made from.
 */
export function foodRefusal(food: FoodInfo, rules: DietRules): string | null {
  for (const allergy of rules.allergies) {
    const name = (ALLERGIES[allergy] ?? allergy).toLowerCase();
    if (food.origins.some((origin) => ALWAYS_HAS[origin] === allergy)) return `Contains ${name}, which you're allergic to`;
    if (food.allergens.includes(allergy)) return `Contains or may contain ${name}, which you're allergic to`;
  }
  // Water and salt come from nowhere and have no energy. Anything else without an origin was never described.
  if (!food.origins.length && food.per100.kcal > 0) return `${food.name} has no diet facts, so it can't be checked`;
  // An unknown diet allows nothing.
  const mayEat = MAY_EAT[rules.dietType] ?? [];
  const wrong = food.origins.find((origin) => !mayEat.includes(origin));
  if (wrong) return `Contains ${wrong}, which isn't in your diet`;
  if (!rules.eggs && food.origins.includes("egg")) return "Contains egg, which you don't eat";
  if (!rules.dairy && food.origins.includes("dairy")) return "Contains dairy, which you don't eat";
  const disliked = rules.dislikes.find((word) => [food.name, ...food.aliases].some((name) => mentions(name, word)));
  return disliked ? `Contains ${disliked.trim().toLowerCase()}, which you don't like` : null;
}

/** Why this meal can't be suggested, or null. Allergies are named before anything else, and certain ones before possible ones. */
export function refusal(meal: MealInfo, rules: DietRules): string | null {
  if (!meal.items.length) return "This meal has no ingredient list, so it can't be checked";
  const reasons = meal.items.map(({ food }) => foodRefusal(food, rules)).filter((reason) => reason !== null);
  const allergic = reasons.filter((reason) => reason.endsWith("allergic to"));
  return allergic.find((reason) => !reason.includes("may contain")) ?? allergic[0] ?? reasons[0] ?? null;
}

export const allowed = (meal: MealInfo, rules: DietRules) => refusal(meal, rules) === null;
