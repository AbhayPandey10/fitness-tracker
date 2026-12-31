import type { Nutrients } from "./types";
import type { DietDay } from "./view";

/** The meal to open by itself. After the last meal of the day, one that was missed earlier is offered but not opened. */
export function mealAhead({ slots, nextSlotId }: Pick<DietDay, "slots" | "nextSlotId">) {
  const index = slots.findIndex(({ slot }) => slot.id === nextSlotId);
  return index < 0 || slots.slice(index).some(({ logs }) => logs.length) ? null : nextSlotId;
}

export const whole = (value: number) => Math.round(value).toLocaleString("en-GB");
const PARTS: Record<string, string> = { "0.25": "¼", "0.5": "½", "0.75": "¾" };

/** 1.5 becomes "1½". */
export function amountText(scale: number) {
  const base = Math.floor(scale + 0.001);
  const part = Math.round((scale - base) * 100) / 100;
  if (!part) return `${base}`;
  return PARTS[part] ? `${base || ""}${PARTS[part]}` : `${Math.round(scale * 100) / 100}`;
}
export const portions = (scale: number) => `${amountText(scale)} ${scale > 1 ? "portions" : "portion"}`;

/** "5 pieces" at 1.8 portions is "9 pieces". Null when the words can't be counted, such as "1 bowl and 2 rotis". */
export function portionText(text: string, scale: number) {
  if (scale === 1) return text;
  const [, count, unit] = /^(\d+) ([a-z ]+)$/.exec(text) ?? [];
  const total = Number(count) * scale;
  return unit && Number(count) > 1 && total > 1 && !/ (and|with|or) /.test(unit) && Math.abs(total * 2 - Math.round(total * 2)) < 0.01 ? `${amountText(Math.round(total * 2) / 2)} ${unit}` : null;
}

export const scaled = (one: Nutrients, by: number): Nutrients => ({ kcal: one.kcal * by, protein: one.protein * by, carbs: one.carbs * by, fat: one.fat * by, fibre: one.fibre * by });

export const litres = (ml: number) => (ml < 1000 ? `${ml} ml` : `${Math.round(ml / 10) / 100} ${ml === 1000 ? "litre" : "litres"}`);

/** Grams as weighed, with whole kilos for large amounts. */
export const gramsText = (grams: number) => (grams >= 1000 ? `${Math.round(grams / 10) / 100} kg` : `${grams < 10 ? Math.round(grams * 10) / 10 : Math.round(grams)} g`);

/** "about 2 slices", when the food comes in pieces and the amount is close to a half or a whole. */
export function piecesText(grams: number, unitName: string | null, unitGrams: number | null) {
  if (!unitName || !unitGrams) return null;
  const count = Math.round((grams / unitGrams) * 2) / 2;
  if (count < 0.5 || Math.abs(count * unitGrams - grams) > 0.15 * grams) return null;
  return `about ${amountText(count)} ${count > 1 ? plural(unitName) : unitName}`;
}
export const plural = (unit: string) => (/(s|x|ch|sh)$/.test(unit) ? `${unit}es` : /[^aeiou]y$/.test(unit) ? `${unit.slice(0, -1)}ies` : /f$/.test(unit) ? `${unit.slice(0, -1)}ves` : `${unit}s`);
