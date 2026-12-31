import { build, rounded } from "./sums";
import type { MealInfo, Nutrients } from "./types";

export const times = (nutrients: Nutrients, by: number) => rounded(build((key) => nutrients[key] * by));
export const ofGrams = (per100: Nutrients, grams: number) => times(per100, grams / 100);

/** What `scale` portions of a meal hold. */
export const nutrientsOf = (meal: MealInfo, scale: number) => rounded(build((key) => meal.items.reduce((sum, { food, grams }) => sum + (food.per100[key] * grams) / 100, 0) * scale));

/** The portions a meal comes in, smallest first. */
export function scalesOf({ least, most, step }: Pick<MealInfo, "least" | "most" | "step">): number[] {
  if (!(step > 0)) return [least];
  return Array.from({ length: Math.floor((most - least) / step + 1e-6) + 1 }, (_, index) => Math.round((least + index * step) * 1000) / 1000);
}

/** How far a meal is from what is wanted. 0 is a perfect match. Energy and protein count most. */
export function misfit(has: Nutrients, want: Nutrients): number {
  const off = (key: keyof Nutrients) => (has[key] - want[key]) / Math.max(want[key], 1);
  const short = (key: keyof Nutrients) => Math.max(0, -off(key));
  const over = (key: keyof Nutrients) => Math.max(0, off(key));
  return Math.abs(off("kcal")) + 1.4 * short("protein") + 0.2 * over("protein") + 0.25 * over("carbs") + 0.1 * short("carbs") + 0.3 * over("fat") + 0.05 * short("fat") + 0.15 * short("fibre");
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
