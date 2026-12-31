import type { ALLERGIES, BUDGETS, CUISINES, DIETS } from "@/features/onboarding/options";

/** Energy in kcal, the rest in grams. */
export type Nutrients = { kcal: number; protein: number; carbs: number; fat: number; fibre: number };
export const NUTRIENTS = ["kcal", "protein", "carbs", "fat", "fibre"] as const;

export type Allergen = keyof typeof ALLERGIES;
/** Where a food comes from. Decides which diets may eat it. */
export const ORIGINS = ["plant", "dairy", "egg", "fish", "shellfish", "meat", "honey"] as const;
export type Origin = (typeof ORIGINS)[number];

/** Nutrients are per 100 g, as weighed in the recipe. */
export type FoodInfo = { id: string; name: string; aliases: string[]; per100: Nutrients; origins: Origin[]; allergens: Allergen[]; cost: number; unitName: string | null; unitGrams: number | null };

export const SLOTS = ["breakfast", "lunch", "snack", "dinner"] as const;
export type SlotKind = (typeof SLOTS)[number];

export type MealInfo = {
  id: string; name: string; cuisine: keyof typeof CUISINES; slots: SlotKind[]; minutes: number; steps: string[];
  /** Needs hours of soaking, chilling or resting first, so it can't be eaten right away. */
  ahead: boolean;
  /** One normal portion. */
  items: { food: FoodInfo; grams: number }[];
  /** What one portion looks like, such as "2 rotis and a bowl". */
  portion: string;
  /** Smallest and largest sensible portion. Pieces that can't be cut use steps of a half or a whole. */
  least: number; most: number; step: number;
};

export type DietRules = { dietType: keyof typeof DIETS; eggs: boolean; dairy: boolean; allergies: Allergen[]; dislikes: string[]; cuisines: (keyof typeof CUISINES)[]; mealsPerDay: number; cookingMinutes: number; budget: keyof typeof BUDGETS };

/** One meal time of a day. `id` is stored with logs, such as "breakfast" or "snack-2". */
export type Slot = { id: string; kind: SlotKind; name: string; share: number };

export type Targets = Nutrients & { waterMl: number };

/** What was logged for a slot. Skipped meals have no nutrients. */
export type Logged = { slot: string; mealId: string | null; day: string; nutrients: Nutrients; status: "eaten" | "skipped" | "out" };

export type Option = { meal: MealInfo; scale: number; nutrients: Nutrients; reason: string; score: number };
