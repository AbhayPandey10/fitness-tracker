import type { FoodInfo } from "./types";
import { wordsOf } from "./words";

/** Foods whose name or aliases have every typed word, or the start of one. Better matches first. */
export function searchFoodList<T extends Pick<FoodInfo, "name" | "aliases">>(foods: T[], query: string): T[] {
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
    .sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name))
    .map((item) => item.food);
}
