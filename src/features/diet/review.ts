import type { Goal } from "@/features/plan/options";
import { addDays, type Day } from "@/lib/days";
import { toShown, unitName, type Units } from "@/lib/units";
import { floorKcal, goalChange, KCAL_PER_KG, maintenanceKcal, withEnergy, workOutTargets, type Person } from "./targets";
import type { Targets } from "./types";

type Input = { weights: { day: Day; kg: number }[]; targets: Targets; goal: Goal; person: Person; today: Day; units?: Units };

/** Weight moves by a kilo or more from day to day, so a trend needs both time and several weigh-ins. */
const LEAST_DAYS = 14;
const LOOK_BACK = 28;
const LEAST_WEIGHTS = 4;
const LARGEST_CHANGE = 150;
const SMALLEST_CHANGE = 30;
/** Reviews never raise energy more than 25% above what the person uses, or above their planned energy when that is larger. Needing even more is a question for a doctor. */
const HIGHEST = 1.25;
/** Smaller differences than this part of body weight a week are noise. */
const CLOSE = 0.002;

const daysBetween = (from: Day, to: Day) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

/** Weigh-ins further than this from the usual are more likely typing mistakes. */
const SLIP = 0.1;
export const looksMistyped = (kg: number, usual: number) => Math.abs(kg / usual - 1) > SLIP;
/** The one in the middle, which a single wrong number can't move. */
export const middleOf = (list: readonly number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;

/** The last four weeks as a straight line, or null when there is too little to go on. `weights` may be in any order. */
export function weightTrend(weights: { day: Day; kg: number }[], today: Day): null | { perWeek: number } {
  const lately = weights.filter(({ day }) => day >= addDays(today, -LOOK_BACK) && day <= today).sort((a, b) => a.day.localeCompare(b.day));
  // One mistyped weight must not decide anything.
  const middle = middleOf(lately.map(({ kg }) => kg));
  const seen = lately.filter(({ kg }) => !looksMistyped(kg, middle));
  const [first, last] = [seen[0], seen.at(-1)];
  // A mistyped newest weight would decide the lower limit, and an accepted review keeps its number.
  if (last !== lately.at(-1)) return null;
  if (!first || !last || seen.length < LEAST_WEIGHTS || daysBetween(first.day, last.day) < LEAST_DAYS || daysBetween(last.day, today) > 7) return null;

  // A straight line through the weigh-ins.
  const xs = seen.map(({ day }) => daysBetween(first.day, day));
  const middleX = xs.reduce((sum, x) => sum + x, 0) / xs.length;
  const middleKg = seen.reduce((sum, { kg }) => sum + kg, 0) / seen.length;
  const perDay = xs.reduce((sum, x, index) => sum + (x - middleX) * (seen[index]!.kg - middleKg), 0) / xs.reduce((sum, x) => sum + (x - middleX) ** 2, 0);
  return { perWeek: perDay * 7 };
}

/** Suggests a small change when weight isn't moving as planned. `weights` are the weigh-ins since the targets began. */
export function reviewTargets({ weights, targets, goal, person, today, units = "METRIC" }: Input): null | { targets: Targets; message: string } {
  const line = weightTrend(weights, today);
  if (!line) return null;
  const { perWeek } = line;

  const now: Person = { ...person, goal };
  const planned = (goalChange(now).kcal * 7) / KCAL_PER_KG;
  const off = perWeek - planned;
  if (Math.abs(off) < now.weightKg * CLOSE) return null;

  const change = Math.max(-LARGEST_CHANGE, Math.min(LARGEST_CHANGE, (-off * KCAL_PER_KG) / 7));
  // Ten weeks' worth is converted, because `toShown` rounds pounds to a half.
  const shown = (rate: number) => (toShown(Math.abs(rate) * 10, units) / 10).toFixed(1);
  const weekly = (rate: number) => `${shown(rate)}\u00a0${unitName(units)}`;
  const same = shown(perWeek) === "0.0";
  const trend = same ? "Your weight has stayed about the same" : `Your weight has gone ${perWeek > 0 ? "up" : "down"} by about ${weekly(perWeek)} a week`;
  const highest = Math.floor((Math.max(workOutTargets(now).targets.kcal, maintenanceKcal(now)) * HIGHEST) / 10) * 10;
  if (change > 0 && targets.kcal > highest - SMALLEST_CHANGE) {
    const so = same ? trend : `You've been ${perWeek > 0 ? "gaining only" : "losing"} about ${weekly(perWeek)} a week`;
    return { targets, message: `${so}, even though your target is already high. Keep eating this much, and please see a doctor soon to find out why. Your weigh-ins will help them.` };
  }
  const wanted = Math.round((targets.kcal + change) / 10) * 10;
  const kcal = Math.max(change > 0 ? Math.min(wanted, highest) : wanted, floorKcal(now));
  const real = kcal - targets.kcal;
  // The lower limit can leave nothing to change, and must never turn "eat less" into "eat more".
  if (Math.abs(real) < SMALLEST_CHANGE || Math.abs(real) > LARGEST_CHANGE || Math.sign(real) !== Math.sign(change)) return null;
  const aim = Math.abs(planned) < 0.05 ? "the plan was to stay about the same" : `the plan was about ${weekly(planned)} ${planned > 0 ? "up" : "down"}`;
  const message = `${trend}, and ${aim}. Eating about ${Math.abs(real)}\u00a0kcal ${real > 0 ? "more" : "less"} a day should bring it closer.`;
  return { targets: withEnergy(now, kcal, message).targets, message };
}
