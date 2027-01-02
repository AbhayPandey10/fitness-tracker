import { looksMistyped, middleOf, weightTrend } from "@/features/diet/review";
import type { Day } from "@/lib/days";
import type { Body, BodyEntry } from "./types";

/** Days after which a weigh-in counts for about a third. Water and food move weight by a kilo from day to day. */
const MEMORY = 7;
const daysBetween = (from: Day, to: Day) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** Raw entries with a calm line through the weights. `entries` are in day order. */
export function bodyOf(entries: Omit<BodyEntry, "odd">[], today: Day): Body {
  const weighed = entries.filter((entry) => entry.weightKg !== null);
  // Compared with its neighbours and not with all of them, because real weight changes over a year.
  const odd = new Set(weighed.filter(({ weightKg }, index) => {
    const around = weighed.slice(Math.max(0, index - 3), index + 4).map((entry) => entry.weightKg!);
    return around.length >= 3 && looksMistyped(weightKg!, middleOf(around));
  }).map(({ id }) => id));
  const used = weighed.filter(({ id }) => !odd.has(id)).map(({ day, weightKg }) => ({ day, kg: weightKg! }));
  let [sum, weight] = [0, 0];
  const trend = used.map(({ day, kg }, index) => {
    const fade = index ? Math.exp(-daysBetween(used[index - 1]!.day, day) / MEMORY) : 0;
    [sum, weight] = [sum * fade + kg, weight * fade + 1];
    return { day, kg: Math.round((sum / weight) * 100) / 100 };
  });
  const line = weightTrend(used, today);
  return { entries: entries.map((entry) => ({ ...entry, odd: odd.has(entry.id) })), trend, perWeekKg: line && Math.round(line.perWeek * 100) / 100 };
}
