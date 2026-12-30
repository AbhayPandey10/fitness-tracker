/** Choices offered in onboarding and understood by the plan engine. */
export const EXPERIENCE = {
  new: { name: "New to it", hint: "Little or no regular training" },
  some: { name: "Some", hint: "On and off, or under a year" },
  steady: { name: "Steady", hint: "One to three years, most weeks" },
  advanced: { name: "Advanced", hint: "Over three years, consistently" },
} as const;
export type Experience = keyof typeof EXPERIENCE;

export const GOALS = {
  v_taper: { name: "Lean V-shape", hint: "Wider shoulders and back, defined waist" },
  muscle: { name: "Build muscle", hint: "Size all over" },
  fat_loss: { name: "Lose fat", hint: "Get leaner and keep your muscle" },
  strength: { name: "Get stronger", hint: "Lift more on the main movements" },
  fitness: { name: "General fitness", hint: "Feel good, move well, stay healthy" },
} as const;
export type Goal = keyof typeof GOALS;

export const MINUTES = [20, 30, 45, 60, 75, 90] as const;
export const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
