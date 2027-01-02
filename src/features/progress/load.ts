import type { LoadType, Pattern } from "@/features/exercises/catalog";
import { stepValue } from "@/features/workout/session";
import { toKg, toShown, type Units } from "@/lib/units";

/** How loads work for each kind of exercise. Everything is in kg; steps follow what the person sees and owns. */

/** A machine or band that helps lift the body. Less of it is harder. */
export const isHelp = ({ loadType, name }: { loadType: LoadType; name: string }) => loadType === "assist" || (loadType === "band" && /\bassisted\b/i.test(name));
/** Above zero when `a` is harder than `b`. */
export const harderBy = (a: number | null, b: number | null, help: boolean) => ((a ?? 0) - (b ?? 0)) * (help ? -1 : 1);

/** How much of the body moves along with the weight. */
const BODY_SHARE: Partial<Record<Pattern, number>> = { squat: 0.6, lunge: 0.6, calf_raise: 0.7, hinge: 0.3, hip_extension: 0.3 };
const BODY = 65;
/** What an exercise lifts on top of the number that is logged: kg of a bar, or a share of the body when weight is only added to it. */
export type Unlogged = { bar?: number; body?: number };
export const unlogged = ({ bar = 0, body = 0 }: Unlogged, bodyKg: number | null) => bar + body * (bodyKg ?? BODY);
/** What is really lifted with a load, with the part of the body that moves too. Help takes some of the body away. */
export const lifting = (exercise: { loadType: LoadType; name: string; pattern?: Pattern } & Unlogged, bodyKg: number | null) => (kg: number) =>
  isHelp(exercise) ? Math.max(10, (bodyKg ?? BODY) - kg) : kg + unlogged(exercise, bodyKg) + (exercise.loadType === "weight" && exercise.pattern ? (BODY_SHARE[exercise.pattern] ?? 0) * (bodyKg ?? BODY) : 0);

export type Rack = { owned: readonly number[]; units: Units; help: boolean; /** Lightest and heaviest that make sense, such as an empty bar or a full backpack */ least?: number; most?: number };

/** The same steps the weight drum uses. */
export function drumStep(shown: number, units: Units) {
  const heavy = shown >= (units === "IMPERIAL" ? 40 : 20);
  return units === "IMPERIAL" ? (heavy ? 5 : 2.5) : heavy ? 2.5 : 1;
}

/** One step heavier (1) or lighter (-1) on the scale, or null when there is none. */
function move(kg: number, direction: 1 | -1, { owned, units, help, least = help ? 0 : 0.5, most = 999 }: Rack) {
  const shown = toShown(kg, units);
  const next = toKg(stepValue(shown, direction, drumStep(shown, units), owned.map((item) => toShown(item, units))) ?? shown, units);
  // Someone who is already past a limit, with a lighter bar or an overfull backpack, can still move on from there.
  const stop = direction > 0 ? next > most : next < (kg < least ? Math.min(0.5, least) : least);
  return toShown(next, units) === shown || stop ? null : next;
}
export const harderStep = (kg: number, rack: Rack) => move(kg, rack.help ? -1 : 1, rack);
export const easierStep = (kg: number, rack: Rack) => move(kg, rack.help ? 1 : -1, rack);

/** Steps towards `goal` and stops before going past it. */
export function towards(kg: number, goal: number, rack: Rack) {
  const direction = Math.sign(goal - kg) as 1 | -1 | 0;
  let now = kg;
  for (let guard = 0; direction && guard < 400; guard++) {
    const next = move(now, direction, rack);
    if (next === null || (next - goal) * direction > 0.13) break;
    now = next;
  }
  return now;
}
/** At least as easy as `goal`, or the easiest there is. Null when nothing is easier than now. */
export function easeTo(kg: number, goal: number, rack: Rack) {
  let now = kg;
  for (let guard = 0; guard < 400 && harderBy(now, goal, rack.help) > 0.13; guard++) {
    const next = easierStep(now, rack);
    if (next === null) break;
    now = next;
  }
  return now === kg ? null : now;
}
