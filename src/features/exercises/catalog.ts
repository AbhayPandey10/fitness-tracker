/** Fixed lists every exercise must use, whether it is starter data or added by a person. */

export const MUSCLE_GROUPS = ["chest", "back", "shoulders", "biceps", "triceps", "forearms", "core", "glutes", "quads", "hamstrings", "calves"] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

/** Every detailed muscle belongs to exactly one ranked group. */
export const MUSCLES = {
  chest: { name: "Chest", group: "chest" },
  upper_chest: { name: "Upper chest", group: "chest" },
  lats: { name: "Lats", group: "back" },
  mid_back: { name: "Mid back", group: "back" },
  traps: { name: "Traps", group: "back" },
  lower_back: { name: "Lower back", group: "back" },
  front_delts: { name: "Front shoulders", group: "shoulders" },
  side_delts: { name: "Side shoulders", group: "shoulders" },
  rear_delts: { name: "Rear shoulders", group: "shoulders" },
  biceps: { name: "Biceps", group: "biceps" },
  triceps: { name: "Triceps", group: "triceps" },
  forearms: { name: "Forearms", group: "forearms" },
  abs: { name: "Abs", group: "core" },
  obliques: { name: "Obliques", group: "core" },
  hip_flexors: { name: "Hip flexors", group: "core" },
  glutes: { name: "Glutes", group: "glutes" },
  abductors: { name: "Outer hips", group: "glutes" },
  quads: { name: "Quads", group: "quads" },
  adductors: { name: "Inner thighs", group: "quads" },
  hamstrings: { name: "Hamstrings", group: "hamstrings" },
  calves: { name: "Calves", group: "calves" },
} as const satisfies Record<string, { name: string; group: MuscleGroup }>;
export type Muscle = keyof typeof MUSCLES;
/** "Chest, front shoulders" */
export const muscleList = (muscles: readonly Muscle[]) => muscles.map((muscle, index) => (index ? MUSCLES[muscle].name.toLowerCase() : MUSCLES[muscle].name)).join(", ");
export const MUSCLE_IDS = Object.keys(MUSCLES) as Muscle[];

export const GROUP_NAMES: Record<MuscleGroup, string> = {
  chest: "Chest", back: "Back", shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms",
  core: "Core", glutes: "Glutes", quads: "Quads", hamstrings: "Hamstrings", calves: "Calves",
};

export const PATTERNS = [
  "horizontal_push", "vertical_push", "chest_fly", "horizontal_pull", "vertical_pull", "straight_arm_pull", "rear_delt", "lateral_raise", "front_raise", "shrug",
  "elbow_flexion", "elbow_extension", "wrist", "squat", "lunge", "hinge", "hip_extension", "knee_flexion", "knee_extension", "hip_abduction", "hip_adduction", "calf_raise",
  "core_flexion", "core_brace", "core_side", "core_rotation", "carry", "conditioning",
] as const;
export type Pattern = (typeof PATTERNS)[number];
export const PATTERN_NAMES: Record<Pattern, string> = {
  horizontal_push: "Push forward", vertical_push: "Push overhead", chest_fly: "Chest fly", horizontal_pull: "Row", vertical_pull: "Pull down or pull up", straight_arm_pull: "Straight-arm pull",
  rear_delt: "Rear shoulder raise", lateral_raise: "Side raise", front_raise: "Front raise", shrug: "Shrug", elbow_flexion: "Curl", elbow_extension: "Triceps extension", wrist: "Wrist or grip",
  squat: "Squat", lunge: "Lunge or split squat", hinge: "Hip hinge or deadlift", hip_extension: "Hip thrust or bridge", knee_flexion: "Leg curl", knee_extension: "Leg extension",
  hip_abduction: "Leg out to the side", hip_adduction: "Leg in to the middle", calf_raise: "Calf raise", core_flexion: "Crunch or leg raise", core_brace: "Plank or hold", core_side: "Side core",
  core_rotation: "Twist or anti-twist", carry: "Carry", conditioning: "Heart rate work",
};

/** `load` says how the equipment makes an exercise heavier. `where` decides which checklist shows it. */
export const EQUIPMENT = {
  band: { name: "Resistance band", where: ["home", "gym"], load: "band" },
  door_anchor: { name: "Door anchor", where: ["home"], load: null },
  dumbbells: { name: "Dumbbells", where: ["home", "gym"], load: "weight" },
  kettlebell: { name: "Kettlebell", where: ["home", "gym"], load: "weight" },
  backpack: { name: "Backpack to load", where: ["home"], load: "weight" },
  pullup_bar: { name: "Pull-up bar", where: ["home", "gym"], load: null },
  bench: { name: "Bench", where: ["home", "gym"], load: null },
  chair: { name: "Sturdy chair", where: ["home"], load: null },
  table: { name: "Heavy table", where: ["home"], load: null },
  step: { name: "Step or stair", where: ["home", "gym"], load: null },
  towel: { name: "Towel", where: ["home"], load: null },
  ab_wheel: { name: "Ab wheel", where: ["home", "gym"], load: null },
  dip_bars: { name: "Dip bars", where: ["home", "gym"], load: null },
  barbell: { name: "Barbell and plates", where: ["home", "gym"], load: "weight" },
  rack: { name: "Squat rack", where: ["home", "gym"], load: null },
  cables: { name: "Cable machine", where: ["gym"], load: "weight" },
  lat_pulldown: { name: "Lat pulldown", where: ["gym"], load: "weight" },
  row_machine: { name: "Row machine", where: ["gym"], load: "weight" },
  chest_press: { name: "Chest press machine", where: ["gym"], load: "weight" },
  pec_deck: { name: "Pec deck", where: ["gym"], load: "weight" },
  shoulder_press: { name: "Shoulder press machine", where: ["gym"], load: "weight" },
  assisted_pullup: { name: "Assisted pull-up machine", where: ["gym"], load: "assist" },
  smith: { name: "Smith machine", where: ["gym"], load: "weight" },
  leg_press: { name: "Leg press", where: ["gym"], load: "weight" },
  hack_squat: { name: "Hack squat", where: ["gym"], load: "weight" },
  leg_extension: { name: "Leg extension", where: ["gym"], load: "weight" },
  leg_curl: { name: "Leg curl", where: ["gym"], load: "weight" },
  calf_machine: { name: "Calf raise machine", where: ["gym"], load: "weight" },
  hip_machine: { name: "Hip abductor and adductor", where: ["gym"], load: "weight" },
  back_extension: { name: "Back extension bench", where: ["gym"], load: null },
} as const satisfies Record<string, { name: string; where: readonly ("home" | "gym")[]; load: "weight" | "band" | "assist" | null }>;
export type Equipment = keyof typeof EQUIPMENT;
export const EQUIPMENT_IDS = Object.keys(EQUIPMENT) as Equipment[];

/** What a person can say hurts or is limited. Exercises list the joints they load most. */
export const JOINTS = { shoulder: "Shoulder", elbow: "Elbow", wrist: "Wrist", neck: "Neck", lower_back: "Lower back", hip: "Hip", knee: "Knee", ankle: "Ankle or foot" } as const;
export type Joint = keyof typeof JOINTS;
export const JOINT_IDS = Object.keys(JOINTS) as Joint[];

export type LoadType = "weight" | "band" | "assist" | "bodyweight";

/** Each entry in `needs` is one requirement, and "bench/chair" means either will do. */
export function loadTypeOf(needs: readonly string[]): LoadType {
  const loads = needs.flatMap((need) => need.split("/")).map((item) => EQUIPMENT[item as Equipment]?.load);
  return loads.find((load) => load === "assist") ?? loads.find((load) => load === "weight") ?? loads.find((load) => load === "band") ?? "bodyweight";
}

export function canDo(needs: readonly string[], have: ReadonlySet<string>) {
  return needs.every((need) => need.split("/").some((item) => have.has(item)));
}
