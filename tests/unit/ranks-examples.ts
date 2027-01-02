import { MUSCLE_GROUPS, type MuscleGroup } from "@/features/exercises/catalog";
import { calculateRanks } from "@/features/ranks/ranks";
import type { RankSex } from "@/features/ranks/config";
import type { RankSet } from "@/features/ranks/types";
import { rankOf } from "@/features/ranks/strength";
import { exercise, log, person, set, START } from "./ranks-people";

/** The example sets shown to people for each tier. Each one comes from logging the same set on three days. */

/** Tried in order. Ones that can carry weight come before long sets without any. */
const TRY: Record<"gym" | "home", Record<MuscleGroup, string[]>> = {
  gym: {
    chest: ["barbell-bench-press"], back: ["barbell-row"], shoulders: ["barbell-overhead-press"], biceps: ["barbell-curl"], triceps: ["close-grip-bench-press"], forearms: ["farmer-carry"],
    core: ["hanging-knee-raise", "hanging-leg-raise", "toes-to-bar", "dragon-flag"], glutes: ["deadlift"], quads: ["barbell-back-squat"], hamstrings: ["barbell-rdl"], calves: ["backpack-calf-raise"],
  },
  home: {
    chest: ["push-up", "backpack-push-up", "one-arm-push-up", "dumbbell-floor-press"], back: ["pull-up", "weighted-pull-up", "feet-raised-table-row"], shoulders: ["pike-push-up", "handstand-push-up", "standing-dumbbell-press"],
    biceps: ["dumbbell-curl"], triceps: ["close-grip-push-up", "backpack-push-up", "one-arm-push-up", "dumbbell-floor-press"], forearms: ["dead-hang", "farmer-carry"],
    core: ["lying-leg-raise", "hanging-leg-raise", "toes-to-bar", "hollow-hold", "l-sit"], glutes: ["weighted-bulgarian-split-squat"], quads: ["pistol-squat", "weighted-bulgarian-split-squat"],
    hamstrings: ["nordic-negative", "nordic-curl", "dumbbell-rdl"], calves: ["single-leg-calf-raise", "backpack-calf-raise"],
  },
};
const MOST: Record<string, number> = { "backpack-push-up": 20, "dumbbell-floor-press": 50, "weighted-pull-up": 50, "standing-dumbbell-press": 40, "dumbbell-curl": 40, "farmer-carry": 80, "weighted-bulgarian-split-squat": 90, "backpack-calf-raise": 80 };

/** The level of a muscle after the same set on three days. */
export const levelAfter = (group: MuscleGroup, id: string, one: RankSet, sex: RankSex, kg: number) =>
  calculateRanks(person([0, 3, 7].map((day) => log(day, { [id]: [one] })), { sex, weights: [{ day: START, kg }] })).groups[group].current?.level ?? 0;

export type Example = { place: "gym" | "home"; group: MuscleGroup; tier: number; sex: RankSex; kg: number; id: string; set: RankSet; level: number };
/** The easiest set that lands in the first division of a tier, or null. */
function easiest(id: string, group: MuscleGroup, tier: number, sex: RankSex, kg: number, place: "gym" | "home") {
  const item = exercise(id);
  const loaded = item.loadType !== "bodyweight";
  const sets: RankSet[] = [];
  if (loaded) for (const amount of item.timed ? [45] : place === "gym" ? [10, 8, 12] : [12, 10, 15]) for (let load = 1; load <= (place === "gym" ? 400 : (MOST[id] ?? 40)); load += load < 20 ? 1 : 2.5) sets.push(set(amount, load));
  else for (let amount = item.timed ? 5 : 1; amount <= (item.timed ? 90 : 15); amount += item.timed ? 5 : 1) sets.push(set(amount));
  for (const one of sets) {
    const level = levelAfter(group, id, one, sex, kg);
    if (level >= tier - 1e-9 && rankOf(level).label === rankOf(tier).label) return { id, set: one, level };
  }
  return null;
}

export const PEOPLE = [["MALE", 60], ["FEMALE", 60], ["MALE", 80]] as const;
export const examples = (): Example[] =>
  PEOPLE.flatMap(([sex, kg]) => MUSCLE_GROUPS.flatMap((group) => [3, 5, 7].flatMap((tier) => (["gym", "home"] as const).map((place): Example => {
    for (const id of TRY[place][group]) {
      const found = easiest(id, group, tier, sex, kg, place);
      if (found) return { place, group, tier, sex, kg, ...found };
    }
    throw new Error(`No ${place} example: ${group} ${rankOf(tier).label}, ${sex} ${kg} kg`);
  }))));
