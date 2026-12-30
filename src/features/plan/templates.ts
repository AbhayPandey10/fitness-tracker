import type { MuscleGroup, Pattern } from "@/features/exercises/catalog";
import type { Goal } from "./options";

/** One place in a session. Earlier patterns are preferred; the group is the fallback when none of them can be done. */
export type Slot = { group: MuscleGroup; patterns: Pattern[]; size: "big" | "small" | "core"; muscles?: string[] };
export type Session = { title: string; slots: Slot[] };

const big = (group: MuscleGroup, ...patterns: Pattern[]): Slot => ({ group, patterns, size: "big" });
const small = (group: MuscleGroup, patterns: Pattern[], muscles?: string[]): Slot => ({ group, patterns, size: "small", muscles });
const core = (...patterns: Pattern[]): Slot => ({ group: "core", patterns, size: "core" });

const chest = big("chest", "horizontal_push");
const upperChest: Slot = { ...big("chest", "horizontal_push", "chest_fly"), muscles: ["upper_chest"] };
const press = big("shoulders", "vertical_push");
const pulldown = big("back", "vertical_pull", "straight_arm_pull");
const row = big("back", "horizontal_pull");
const squat = big("quads", "squat", "lunge");
const lunge = big("quads", "lunge", "squat");
const hinge = big("hamstrings", "hinge", "knee_flexion");
const thrust = big("glutes", "hip_extension");
const sides = small("shoulders", ["lateral_raise"], ["side_delts"]);
const rear = small("shoulders", ["rear_delt"], ["rear_delts"]);
const sweep = small("back", ["straight_arm_pull", "vertical_pull"], ["lats"]);
const fly = small("chest", ["chest_fly", "horizontal_push"]);
const curl = small("biceps", ["elbow_flexion"]);
const triceps = small("triceps", ["elbow_extension", "horizontal_push"]);
const legCurl = small("hamstrings", ["knee_flexion", "hinge"]);
const calves = small("calves", ["calf_raise"]);
const brace = core("core_brace");
const flex = core("core_flexion");
const side = core("core_side", "core_rotation");
const finisher: Slot = { group: "core", patterns: ["conditioning", "carry"], size: "core" };

const push: Session = { title: "Chest, shoulders, triceps", slots: [chest, press, sides, upperChest, triceps, brace, fly] };
const pull: Session = { title: "Back and biceps", slots: [pulldown, row, rear, curl, flex, sweep, row] };
const legs: Session = { title: "Legs and abs", slots: [squat, hinge, lunge, calves, flex, legCurl, thrust] };
const width: Session = { title: "Shoulders and back width", slots: [sides, pulldown, press, row, side, rear, sweep] };
const upper: Session = { title: "Upper body", slots: [chest, row, press, pulldown, curl, triceps, sides, side] };
const lower: Session = { title: "Lower body", slots: [squat, hinge, thrust, calves, side, lunge, legCurl] };
const fullA: Session = { title: "Full body A", slots: [squat, chest, row, hinge, brace, sides, curl, calves] };
const fullB: Session = { title: "Full body B", slots: [hinge, press, pulldown, lunge, side, triceps, rear, calves] };
const fullC: Session = { title: "Full body C", slots: [lunge, row, upperChest, thrust, flex, curl, triceps, sides] };
const easy: Session = { title: "Easy core and shoulders", slots: [brace, rear, side, calves] };

/** Used to complete a session when equipment or limits leave it nearly empty. */
export const TOP_UP: Slot[] = [thrust, squat, brace, calves, side, hinge, flex, row, chest];

/** Different ways to give a muscle group one more exercise, best first. */
export const EXTRA: Record<MuscleGroup, Slot[]> = {
  chest: [upperChest, fly], back: [sweep, row, pulldown], shoulders: [rear, sides, press], biceps: [curl], triceps: [triceps],
  forearms: [small("forearms", ["wrist", "elbow_flexion"])], core: [flex, side, brace], glutes: [thrust, small("glutes", ["hip_abduction"])],
  quads: [small("quads", ["knee_extension", "lunge"]), lunge], hamstrings: [legCurl], calves: [calves],
};

const again = (session: Session, title: string): Session => ({ ...session, title });

/** Which sessions make up a week. Everyone trains the whole body; a V-shape goal gets an extra shoulder and back day. */
export function weekTemplate(days: number, goal: Goal): Session[] {
  const shape = goal === "v_taper";
  const week =
    days <= 1 ? [fullA]
    : days === 2 ? [fullA, fullB]
    : days === 3 ? [fullA, fullB, fullC]
    : days === 4 ? (shape ? [push, pull, legs, width] : [upper, lower, again(upper, "Upper body, second round"), again(lower, "Lower body, second round")])
    : days === 5 ? [push, pull, legs, shape ? width : upper, shape ? again(upper, "Upper body, lighter") : lower]
    : [push, pull, legs, again(shape ? width : push, shape ? width.title : "Chest and shoulders again"), again(pull, "Back and biceps again"), again(lower, "Legs again"), ...(days > 6 ? [easy] : [])];
  // Goals about health and fat loss end some sessions with something that raises the heart rate.
  if (goal !== "fat_loss" && goal !== "fitness") return week;
  return week.map((session, index) => (index % 2 === 0 ? { ...session, slots: [...session.slots.slice(0, 4), finisher, ...session.slots.slice(4)] } : session));
}
