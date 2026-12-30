import { MUSCLES } from "@/features/exercises/catalog";
import { tierIndex, type Tier } from "@/features/exercises/difficulty";
import { isAllowed, LEVEL_CAP, mainGroups } from "./engine";
import type { LibraryExercise, PlanInput, Place } from "./types";

/** Movements close enough to stand in for each other. */
const FAMILIES = [
  ["horizontal_push", "chest_fly", "vertical_push"], ["horizontal_pull", "vertical_pull", "straight_arm_pull"], ["rear_delt", "horizontal_pull"], ["lateral_raise", "front_raise", "vertical_push"],
  ["squat", "lunge", "knee_extension"], ["hinge", "hip_extension", "knee_flexion"], ["core_flexion", "core_brace", "core_side", "core_rotation"],
];
const related = (a: string, b: string) => FAMILIES.some((family) => family.includes(a) && family.includes(b));

export type SwapContext = Pick<PlanInput, "limitations" | "avoid" | "experience"> & { have: ReadonlySet<string>; exclude: ReadonlySet<string> };

/** Exercises that train the same muscles, fit the person's equipment, level and injuries, best match first. */
export function suggestSwaps(current: LibraryExercise, library: readonly LibraryExercise[], context: SwapContext, count = 6) {
  // Someone already doing a harder exercise may swap to one just as hard.
  const cap = Math.max(LEVEL_CAP[context.experience], tierIndex(current.tier));
  const groups = mainGroups(current);
  return library
    .filter((exercise) => exercise.id !== current.id && !context.exclude.has(exercise.id) && isAllowed(exercise, context, context.have) && tierIndex(exercise.tier) <= cap)
    .filter((exercise) => mainGroups(exercise).some((group) => groups.includes(group)) && (exercise.pattern === current.pattern || related(exercise.pattern, current.pattern) || exercise.primary[0] === current.primary[0]))
    .map((exercise) => {
      const shared = exercise.primary.filter((muscle) => current.primary.includes(muscle)).length;
      const points = (exercise.pattern === current.pattern ? 8 : related(exercise.pattern, current.pattern) ? 3 : 0) + (exercise.primary[0] === current.primary[0] ? 6 : 0) + shared * 2
        + exercise.staple - Math.abs(tierIndex(exercise.tier) - tierIndex(current.tier)) * 2 + (exercise.id === current.easierId || exercise.easierId === current.id ? 2 : 0);
      return { exercise, points, reason: whySwap(current, exercise) };
    })
    .sort((a, b) => b.points - a.points || a.exercise.id.localeCompare(b.exercise.id))
    .slice(0, count);
}

function whySwap(current: LibraryExercise, next: LibraryExercise) {
  const muscle = MUSCLES[next.primary.find((item) => current.primary.includes(item)) ?? next.primary[0]!].name.toLowerCase();
  const steps = tierIndex(next.tier as Tier) - tierIndex(current.tier);
  const effort = steps === 0 ? "about as difficult" : steps > 0 ? "more difficult" : "less difficult";
  return next.pattern === current.pattern ? `Same movement for ${muscle}, ${effort}` : `Also works ${muscle}, ${effort}`;
}
