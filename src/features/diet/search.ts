import { COMMON_IDS } from "./common";
import type { FoodInfo } from "./types";
import { wordsOf } from "./words";

const COMMON = new Map(COMMON_IDS.map((id, index) => [id, index]));
/** "Tea with milk" is a tea and "Roti, no oil" is a roti, so what comes after such a word counts for less. */
const mainPart = (name: string) => name.split(/ (?:with|without|in|no) |\(/)[0]!;
/** 0 for everyday foods as they are eaten, 2 for ingredients: dry, raw, or used by the spoon. People mostly log what was on the plate. */
function distance({ id, name, unitName }: Pick<FoodInfo, "id" | "name" | "unitName">) {
  if (COMMON.has(id)) return 0;
  return / (dry|dried|raw|flour|powder|oil|batter|paste|masala) /.test(wordsOf(name)) || unitName === "teaspoon" || unitName === "pinch" ? 2 : 1;
}

/** Foods whose name or aliases have every typed word, or the start of one. An exact name comes first, then whole words before word starts, then ready food before ingredients, and what `clashes` with the person's diet after the rest. */
export function searchFoodList<T extends Pick<FoodInfo, "id" | "name" | "aliases" | "unitName">>(foods: T[], query: string, clashes: (food: T) => boolean = () => false): T[] {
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
    .map((item) => {
      const names = [item.food.name, ...item.food.aliases].map(mainPart);
      const whole = names.some((name) => parts.every((part) => wordsOf(name).includes(` ${part} `)));
      // "Toned milk" is a kind of milk, "Milk coffee" isn't. Its own name counts before another name, so tofu (bean curd) isn't the first curd.
      const kind = names.findIndex((name) => wordsOf(name.split(",")[0]!).endsWith(` ${typed} `));
      // Smaller comes first.
      return { ...item, order: [Number(clashes(item.food)), Number(wordsOf(item.food.name).trim() !== typed), Number(!whole), distance(item.food), kind < 0 ? 2 : Math.min(kind, 1), COMMON.get(item.food.id) ?? COMMON.size] };
    })
    .sort((a, b) => a.order.reduce((first, value, index) => first || value - b.order[index]!, 0) || b.score - a.score || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name))
    .map((item) => item.food);
}
