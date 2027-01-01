import { build, rounded } from "./sums";
import type { MealInfo, Nutrients } from "./types";

/** Not rounded, so a log can be made larger again without losing anything. Round when showing it. */
export const times = (nutrients: Nutrients, by: number) => build((key) => nutrients[key] * by);
export const ofGrams = (per100: Nutrients, grams: number) => times(per100, grams / 100);

/** What `scale` portions of a meal hold, exactly and as shown. */
export const exactNutrientsOf = (meal: MealInfo, scale: number) => build((key) => meal.items.reduce((sum, { food, grams }) => sum + (food.per100[key] * grams) / 100, 0) * scale);
export const nutrientsOf = (meal: MealInfo, scale: number) => rounded(exactNutrientsOf(meal, scale));

/** The portions a meal comes in, smallest first. */
export function scalesOf({ least, most, step }: Pick<MealInfo, "least" | "most" | "step">): number[] {
  if (!(step > 0)) return [least];
  return Array.from({ length: Math.floor((most - least) / step + 1e-6) + 1 }, (_, index) => Math.round((least + index * step) * 1000) / 1000);
}

/** How far a meal is from what is wanted. 0 is a perfect match. Energy and protein count most, and too little energy counts more than too much. Some extra fibre is fine, but not twice as much all day. */
export function misfit(has: Nutrients, want: Nutrients): number {
  const off = (key: keyof Nutrients) => (has[key] - want[key]) / Math.max(want[key], 1);
  const short = (key: keyof Nutrients) => Math.max(0, -off(key));
  const over = (key: keyof Nutrients) => Math.max(0, off(key));
  return Math.abs(off("kcal")) + 0.7 * short("kcal") + 1.6 * short("protein") + 0.35 * over("protein") + 0.25 * over("carbs") + 0.1 * short("carbs") + 0.3 * over("fat") + 0.05 * short("fat") + 0.15 * short("fibre") + 0.2 * Math.max(0, off("fibre") - 0.3);
}

/** The allowed portion that comes closest to what is wanted. */
export function bestScale(meal: MealInfo, want: Nutrients): number {
  let best = { scale: meal.least, cost: Infinity };
  for (const scale of scalesOf(meal)) {
    const cost = misfit(nutrientsOf(meal, scale), want);
    if (cost < best.cost - 1e-9) best = { scale, cost };
  }
  return best.scale;
}
