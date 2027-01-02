import type { LoadType } from "./catalog";

/**
 * What number to type as the weight. Ranks read logged weights with exactly this meaning (`RATINGS` in features/ranks/config.ts),
 * so a change here needs the same change there. Pure and keyed by id, so the player can use it without a connection.
 */
export type LoadKind = "one" | "total" | "bar" | "plates" | "machine" | "side" | "added" | "help" | "band" | "optional" | "own";
/** `short` follows the unit, as in "kg, one dumbbell". */
export type LoadLabel = { kind: LoadKind; short: string; long: string };

const list = (ids: string) => new Set(ids.trim().split(/\s+/));
/** One dumbbell, also when each hand holds one. */
const ONE = list(`
  dumbbell-floor-press dumbbell-bench-press incline-dumbbell-press dumbbell-fly dumbbell-overhead-triceps dumbbell-skull-crusher dumbbell-kickback dumbbell-shoulder-press
  standing-dumbbell-press arnold-press dumbbell-lateral-raise lying-side-raise dumbbell-front-raise rear-delt-fly dumbbell-row chest-supported-row renegade-row dumbbell-pullover
  dumbbell-shrug dumbbell-curl hammer-curl incline-dumbbell-curl concentration-curl preacher-curl wrist-curl reverse-wrist-curl dumbbell-reverse-lunge dumbbell-step-up dumbbell-rdl dumbbell-leg-curl`);
const BAR = list(`
  barbell-bench-press incline-barbell-press close-grip-bench-press smith-incline-press skull-crusher barbell-overhead-press barbell-row barbell-shrug barbell-curl
  barbell-back-squat barbell-front-squat smith-squat smith-split-squat barbell-rdl deadlift sumo-deadlift barbell-hip-thrust smith-hip-thrust`);
/** One end of the bar stays on the floor, so the plates are what counts. Ranks add a fixed part for the bar. */
const PLATES = list("landmine-press t-bar-row");
const MACHINE = list(`
  machine-chest-press pec-deck-fly cable-pushdown cable-overhead-triceps machine-shoulder-press cable-lateral-raise cable-face-pull reverse-pec-deck cable-row machine-row lat-pulldown close-grip-pulldown
  single-arm-pulldown straight-arm-cable-pulldown cable-curl hack-squat leg-press leg-extension cable-pull-through cable-kickback hip-abduction-machine hip-adduction-machine lying-leg-curl seated-leg-curl
  machine-calf-raise leg-press-calf-raise cable-crunch pallof-press-cable cable-woodchop`);
/** Two cables at once, where one of them is typed. */
const SIDE = list("cable-fly low-cable-fly");
const ADDED = list("weighted-pull-up backpack-push-up");
/** Equipment to hold on to. Its weight changes nothing. */
const OPTIONAL = list("deficit-push-up bar-inverted-row");
const TOTAL = list(`
  cable-chest-press kettlebell-press kettlebell-row backpack-row backpack-curl reverse-curl backpack-squat goblet-squat pause-goblet-squat backpack-reverse-lunge weighted-bulgarian-split-squat backpack-rdl
  dumbbell-single-leg-rdl kettlebell-deadlift kettlebell-swing backpack-hip-thrust backpack-calf-raise seated-calf-raise suitcase-hold`);

const LABELS: Record<LoadKind, Omit<LoadLabel, "kind">> = {
  one: { short: "one dumbbell", long: "Type the weight of one dumbbell, not both together." },
  total: { short: "total", long: "Type all the weight you use, added together." },
  bar: { short: "with the bar", long: "Type the plates and the bar together." },
  plates: { short: "plates only", long: "Type only the plates, not the bar. Type 0 for an empty bar." },
  machine: { short: "on the machine", long: "Type the number shown on the machine." },
  side: { short: "one side", long: "Type the weight on one side, not both together." },
  added: { short: "added", long: "Type only the weight you add, without your body." },
  help: { short: "of help", long: "Type how much the machine or band helps. Less help is harder." },
  band: { short: "on the band", long: "Type the resistance printed on the band." },
  optional: { short: "optional", long: "You can leave the weight empty. It doesn't make this exercise harder." },
  own: { short: "your usual way", long: "Type the weight the same way each time, so you can compare." },
};

function kindOf({ exerciseId: id, name, loadType }: { exerciseId: string; name: string; loadType: LoadType }): LoadKind | null {
  if (loadType === "bodyweight") return null;
  if (loadType === "assist" || (loadType === "band" && /\bassisted\b/i.test(name))) return "help";
  if (loadType === "band") return "band";
  // One weight in each hand, which may also be a kettlebell or a bag.
  if (ONE.has(id) || id === "farmer-carry") return "one";
  const kinds = [["bar", BAR], ["plates", PLATES], ["machine", MACHINE], ["side", SIDE], ["added", ADDED], ["optional", OPTIONAL], ["total", TOTAL]] as const;
  return kinds.find(([, ids]) => ids.has(id))?.[0] ?? "own";
}

/** Null when there is no weight to type. */
export function loadLabel(exercise: { exerciseId: string; name: string; loadType: LoadType }): LoadLabel | null {
  const kind = kindOf(exercise);
  if (!kind) return null;
  if (exercise.exerciseId === "farmer-carry") return { kind, short: "in one hand", long: "Type the weight in one hand, not both together." };
  return { kind, ...LABELS[kind] };
}
