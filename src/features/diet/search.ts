import type { FoodInfo } from "./types";
import { wordsOf } from "./words";

/** Foods whose name or aliases have every typed word, or the start of one. Better matches first, and what `clashes` with the person's diet after the rest. */
export function searchFoodList<T extends Pick<FoodInfo, "name" | "aliases">>(foods: T[], query: string, clashes: (food: T) => boolean = () => false): T[] {
  const typed = wordsOf(query).trim();
  if (!typed) return [];
  const parts = typed.split(" ");
  const score = (name: string) => {
    const words = wordsOf(name);
    if (!parts.every((part) => words.includes(` ${part}`))) return 0;
    return words === ` ${typed} ` ? 4 : words.startsWith(` ${typed} `) ? 3 : words.startsWith(` ${typed}`) ? 2 : 1;
  };
  return foods
    .map((food) => ({ food, score: Math.max(score(food.name) * 2, ...food.aliases.map((alias) => score(alias) * 2 - 1)) }))
    .filter((item) => item.score > 0)
    .map((item) => ({ ...item, last: Number(clashes(item.food)) }))
    .sort((a, b) => a.last - b.last || b.score - a.score || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name))
    .map((item) => item.food);
}
