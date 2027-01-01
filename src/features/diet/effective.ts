import type { Day } from "@/lib/days";
import { toShown, unitName, type Units } from "@/lib/units";
import { bmi } from "@/features/onboarding/steps";
import { floorKcal, goalChange, LEAST_BMI_TO_LOSE, LEAST_HEALTHY_BMI, maintenanceKcal, mayLose, withEnergy, workOutTargets, type Person, type Step, type WorkedOut } from "./targets";

/** Targets as setup, new answers or an accepted review decided them. */
export type Decided = WorkedOut & {
  /** The day they were decided. Asking to wait with a review copies them to a later day, but doesn't move this. */
  on: Day;
  /** The answers and weight they were decided from. */
  from: Person;
  /** An accepted review keeps its number, even when an old weight is corrected or the weight changes a lot. */
  keep: boolean;
};
/** What the weigh-ins say about the person, for a review to go on from. */
export type Fitted = Required<Pick<Person, "light">> & { reached: Person["reached"] };
type Weight = { day: Day; kg: number };

/** Within this many kilos the target weight counts as reached. */
const CLOSE = 0.5;
/** Once reached it stays reached until the weight is further away than this, because weight moves by a kilo or more from day to day, and more in heavier people. */
const leftAt = (kg: number) => Math.max(1.5, 0.03 * kg);
/** Someone who was too light for a deficit gets none until their BMI is above this. */
const LIGHT_UNTIL = 20.7;

/** Whether the person is on the way down or up to a target weight. */
function heading(person: Person): Person["reached"] {
  const { reached, targetWeightKg: goal, weightKg, heightCm } = person;
  if (goal === null || bmi(goal, heightCm) < LEAST_HEALTHY_BMI) return undefined;
  if (reached) return reached;
  const change = goalChange(person).kcal;
  return change < 0 && goal < weightKg ? "less" : change > 0 && goal > weightKg + CLOSE ? "more" : undefined;
}

/** A weight this far from the one a row was worked out from, as a part of it, means the row no longer fits. */
const FAR = 0.1;
/** Back within this part of the first weight, the row counts again as it was. Smaller than `FAR`, so hovering changes nothing. */
const BACK = 0.05;
const apart = (a: number, b: number) => Math.abs(a / b - 1);

/** Follows the weigh-ins in order, so the answer depends only on the stored weights. `basis` is the weight to work the row out from. */
function follow(from: Person, weights: Weight[], keep: boolean): { basis: number; reached: Person["reached"]; light: boolean } {
  const target = from.targetWeightKg ?? 0;
  let basis = from.weightKg;
  let way = heading(from);
  let reached = from.reached !== undefined;
  let light = from.light ?? false;
  for (const { kg } of weights) {
    const mass = bmi(kg, from.heightCm);
    light = mass < LEAST_BMI_TO_LOSE || (light && mass <= LIGHT_UNTIL);
    const togo = way === "more" ? target - kg : kg - target;
    const next = keep ? basis : apart(kg, from.weightKg) <= BACK ? from.weightKg : apart(kg, basis) > FAR ? kg : basis;
    // Jumping far past the target weight means the first weight was wrong, so the way there may be too.
    if (next !== basis && !reached && !(togo <= CLOSE && togo >= -leftAt(kg))) way = heading({ ...from, weightKg: next });
    basis = next;
    const left = way === "more" ? target - kg : kg - target;
    const was = reached;
    reached = way !== undefined && left <= (reached ? leftAt(kg) : CLOSE);
    // Worked out near the target weight, the row would have no plan to go back to.
    if (was && !reached && basis !== from.weightKg) basis = kg;
  }
  return { basis, reached: reached ? way : undefined, light };
}

/**
 * The targets that count on a day: what was decided, made safe for the weight of that day. Nothing here is stored, so correcting a weight corrects the targets.
 * `weights` are in day order: the last one on or before the day of the decision, then every later one up to the day asked for.
 */
export function effectiveTargets(decided: Decided, weights: Weight[], units: Units = "METRIC"): WorkedOut & Fitted {
  const { on, keep, from: stored, ...row } = decided;
  const first = weights.findLast(({ day }) => day <= on)?.kg ?? stored.weightKg;
  const from = { ...stored, weightKg: first };
  const { basis, reached, light } = follow(from, weights, keep);
  // The weight behind the row has been corrected since, or is far from the latest one.
  const { targets, working, notes } = !keep && Math.abs(basis - stored.weightKg) > 0.001 ? workOutTargets({ ...from, weightKg: basis }) : row;
  const moved: Step[] = basis === first ? [] : [{ label: "Your weight", value: `${toShown(Math.round(basis * 10) / 10, units)}\u00a0${unitName(units)}`, detail: "Your weight is quite different from when this was set, so it's worked out again" }];
  const now: Person = { ...from, weightKg: weights.at(-1)?.kg ?? first, reached, light };
  const fitted = (person: Person, energy: number, why: string) => {
    const worked = withEnergy(person, energy, why);
    return { ...worked, working: [...moved, ...worked.working], reached, light };
  };

  let kcal = targets.kcal;
  // Worked out at the target weight itself, so small ups and downs don't move the energy.
  const settled: Person = { ...now, weightKg: from.targetWeightKg ?? now.weightKg };
  if (reached === "less") kcal = Math.max(kcal, maintenanceKcal(settled));
  if (reached === "more") kcal = Math.min(kcal, maintenanceKcal(settled));
  const floor = floorKcal(now);
  if (kcal === targets.kcal && kcal >= floor) return { targets, working: [...moved, ...working], notes, reached, light };
  if (kcal >= floor) return fitted(settled, kcal, "You're at your target weight, so this keeps you there");
  const why = mayLose(now) ? "The least the app gives at your latest weight, so your body gets what it needs" : "What you use at your latest weight. The app doesn't plan less than that for you";
  return fitted(now, floor, why);
}
