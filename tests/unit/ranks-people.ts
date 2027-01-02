import { readFileSync } from "node:fs";
import { canDo, EQUIPMENT, EQUIPMENT_IDS, MUSCLES, type MuscleGroup } from "@/features/exercises/catalog";
import { parseExercises } from "@/features/exercises/parse";
import { RATINGS, type RankSex } from "@/features/ranks/config";
import { setLevel } from "@/features/ranks/strength";
import type { RankInput, RankLog, RankSet } from "@/features/ranks/types";
import { addDays } from "@/lib/days";

/** Made-up people and logs for the rank tests. */

export const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
export const exercise = (id: string) => library.find((item) => item.id === id)!;
export const START = "2030-01-07";

export const set = (amount: number, loadKg: number | null = null, typo = false): RankSet => ({ amount, loadKg, ...(typo ? { typo } : {}) });
export const log = (after: number, work: Record<string, RankSet[]>, id = `log-${String(after).padStart(5, "0")}`): RankLog => ({ id, day: addDays(START, after), exercises: Object.entries(work).map(([exerciseId, sets]) => ({ exerciseId, name: exercise(exerciseId)?.name ?? exerciseId, sets })) });
export const person = (logs: RankLog[], more: Partial<RankInput> = {}): RankInput => ({ today: logs.at(-1)?.day ?? START, sex: "MALE", age: 30, weights: [{ day: START, kg: 75 }], logs, exercises: library, ...more });

const has = (place: "home" | "gym") => new Set<string>(EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes(place)));
/** What a well-equipped home without a barbell, or a gym without home tricks, can do. */
const HOME = new Set([...has("home")].filter((item) => item !== "barbell" && item !== "rack"));
const GYM = has("gym");
export const mains = (group: MuscleGroup, place: "home" | "gym") =>
  library.filter((item) => RATINGS[item.id]?.of[group] && item.primary.some((muscle) => MUSCLES[muscle].group === group) && canDo(item.needs, place === "home" ? HOME : GYM));

/** Most weight to expect in one dumbbell, bag, band or bar. */
function heaviest(id: string, place: "home" | "gym") {
  const item = exercise(id);
  if (place === "gym") return 400;
  if (item.loadType === "band") return 60;
  // Both dumbbells together, as these take one number for all the weight.
  return id === "weighted-bulgarian-split-squat" || id === "backpack-calf-raise" ? 95 : 42.5;
}
/** The easiest set that shows a level, or null when this exercise can't show it. */
export function setFor(id: string, group: MuscleGroup, level: number, bodyKg: number, sex: RankSex, place: "home" | "gym"): RankSet | null {
  const item = exercise(id);
  const rating = RATINGS[id]!;
  const shows = (amount: number, loadKg: number | null) => (setLevel(id, group, { amount, loadKg }, item.timed, bodyKg, sex) ?? 0) >= level - 1e-9;
  if (!rating.steps && rating.load) {
    if (rating.load < 0) return null;
    for (const amount of item.timed ? [45, 60] : [12, 15]) for (let kg = 0; kg <= heaviest(id, place); kg += kg < 20 ? 1 : 2.5) if (shows(amount, kg)) return set(amount, kg);
    return null;
  }
  for (let amount = 1; amount <= (item.timed ? 300 : 30); amount++) if (shows(amount, null)) return set(amount);
  return null;
}

/**
 * Left out: harder versions of bodyweight moves, which nobody does in their first weeks.
 * What an ordinary man and woman might use for 12 reps in their first weeks, in kg. Our judgement. Weights are for one dumbbell where each hand
 * holds one, and the bar counts where one is used: at least a 15 kg women's or 20 kg men's bar for big lifts, and a light 8 kg one for curls, presses and the like. Only the plates
 * are typed for landmine and T-bar moves. Help for assisted pull-ups is a share of body weight, set in the test.
 */
export const BEGINNER: Record<string, readonly [number, number]> = {
  "dumbbell-floor-press": [12, 6], "dumbbell-bench-press": [12, 6], "incline-dumbbell-press": [10, 5], "barbell-bench-press": [35, 20], "incline-barbell-press": [30, 15],
  "machine-chest-press": [35, 20], "smith-incline-press": [30, 15], "cable-chest-press": [25, 15], "band-chest-press": [25, 15], "dumbbell-fly": [8, 4], "cable-fly": [10, 5], "low-cable-fly": [7.5, 4], "pec-deck-fly": [35, 20], "band-fly": [10, 5],
  "close-grip-bench-press": [30, 17], "band-overhead-triceps": [15, 10], "band-pushdown": [20, 12], "cable-pushdown": [20, 12], "cable-overhead-triceps": [17, 10], "dumbbell-overhead-triceps": [12, 6], "skull-crusher": [20, 10], "dumbbell-skull-crusher": [7, 4], "dumbbell-kickback": [6, 3],
  "band-overhead-press": [20, 10], "dumbbell-shoulder-press": [10, 5], "standing-dumbbell-press": [9, 5], "arnold-press": [8, 4], "barbell-overhead-press": [22, 12], "machine-shoulder-press": [25, 12], "landmine-press": [10, 2.5], "kettlebell-press": [10, 6],
  "band-lateral-raise": [7, 3], "dumbbell-lateral-raise": [6, 3], "cable-lateral-raise": [5, 2.5], "lying-side-raise": [4, 2], "band-front-raise": [10, 5], "dumbbell-front-raise": [6, 3], "band-face-pull": [15, 10], "band-pull-apart": [10, 6], "cable-face-pull": [20, 10], "rear-delt-fly": [6, 3], "reverse-pec-deck": [25, 12],
  "backpack-row": [12, 8], "band-row": [25, 15], "standing-band-row": [25, 15], "dumbbell-row": [16, 8], "chest-supported-row": [12, 6], "barbell-row": [35, 20], "t-bar-row": [25, 10], "cable-row": [35, 20], "machine-row": [35, 20], "kettlebell-row": [16, 8], "renegade-row": [10, 5],
  "kneeling-band-pulldown": [25, 15], "band-assisted-pull-up": [35, 35], "lat-pulldown": [35, 22], "close-grip-pulldown": [37, 22], "single-arm-pulldown": [15, 10], "machine-assisted-pull-up": [35, 35], "straight-arm-band-pulldown": [15, 10], "straight-arm-cable-pulldown": [15, 10], "dumbbell-pullover": [14, 7],
  "dumbbell-shrug": [20, 10], "barbell-shrug": [50, 25], "band-shrug": [30, 20], "band-curl": [15, 8], "backpack-curl": [12, 6], "dumbbell-curl": [8, 4], "hammer-curl": [8, 4], "incline-dumbbell-curl": [7, 3], "concentration-curl": [8, 4], "barbell-curl": [18, 8], "cable-curl": [18, 9], "preacher-curl": [8, 4],
  "wrist-curl": [8, 4], "reverse-wrist-curl": [5, 3], "band-wrist-curl": [10, 6], "reverse-curl": [12, 6], "farmer-carry": [20, 12],
  "backpack-squat": [15, 10], "band-squat": [25, 15], "goblet-squat": [16, 10], "pause-goblet-squat": [14, 8], "barbell-back-squat": [50, 30], "barbell-front-squat": [35, 20], "smith-squat": [45, 25], "hack-squat": [60, 30], "leg-press": [110, 65],
  "backpack-reverse-lunge": [10, 6], "dumbbell-reverse-lunge": [10, 5], "weighted-bulgarian-split-squat": [12, 6], "dumbbell-step-up": [10, 5], "smith-split-squat": [25, 12], "leg-extension": [45, 25], "band-leg-extension": [15, 10], "spanish-squat": [25, 15], "hip-adduction-machine": [45, 30],
  "backpack-rdl": [20, 15], "band-rdl": [35, 25], "dumbbell-rdl": [18, 10], "dumbbell-single-leg-rdl": [10, 6], "barbell-rdl": [50, 30], deadlift: [60, 35], "sumo-deadlift": [60, 35], "kettlebell-deadlift": [32, 20], "kettlebell-swing": [16, 8], "cable-pull-through": [30, 20],
  "band-glute-bridge": [25, 20], "backpack-hip-thrust": [20, 15], "barbell-hip-thrust": [60, 40], "smith-hip-thrust": [60, 40], "cable-kickback": [12, 8], "band-lateral-walk": [15, 10], "hip-abduction-machine": [45, 35], "lying-leg-curl": [30, 18], "seated-leg-curl": [35, 20], "band-leg-curl": [15, 10], "dumbbell-leg-curl": [8, 5],
  "backpack-calf-raise": [0, 0], "seated-calf-raise": [30, 20], "machine-calf-raise": [60, 40], "leg-press-calf-raise": [110, 70], "cable-crunch": [30, 18], "band-crunch": [20, 12], "suitcase-hold": [20, 12], "pallof-press-band": [15, 8], "pallof-press-cable": [15, 8], "cable-woodchop": [15, 8],
};
