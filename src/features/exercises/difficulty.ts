/**
 * Difficulty is how demanding a movement is, not how much weight someone lifts with it.
 * Each part is scored 0 to 5 at the lightest load that makes sense for the exercise.
 *
 * strength   0 almost no effort, 1 most beginners, 2 a full push-up, 3 a full pull-up, 4 a one-arm or lever progression, 5 elite
 * skill      0 follow a machine or hold still, 1 one simple path, 2 needs practice, 3 needs coaching, 4 months to learn, 5 years to learn
 * stability  0 fully supported, 1 standing on two feet, 2 one leg or a narrow base, 3 unstable or moving, 4 one limb holds the body, 5 balancing upside down
 * mobility   0 everyday range, 1 slight stretch, 2 deep squat or arms fully overhead, 3 clearly above average, 4 specialist, 5 extreme
 */
export const TIERS = ["iron", "bronze", "silver", "gold", "platinum", "diamond", "master", "legendary"] as const;
export type Tier = (typeof TIERS)[number];
export type DifficultyScores = { strength: number; skill: number; stability: number; mobility: number };

/** The same scale in short words, for people scoring their own exercise. */
export const LEVELS: Record<keyof DifficultyScores, { name: string; steps: string[] }> = {
  strength: { name: "Strength", steps: ["Almost no effort", "Most beginners can do it", "Like a full push-up", "Like a full pull-up", "Like a one-arm version", "Elite"] },
  skill: { name: "Skill", steps: ["Hold still or follow a machine", "One simple path", "Needs some practice", "Needs coaching", "Months to learn", "Years to learn"] },
  stability: { name: "Balance", steps: ["Fully supported", "Standing on two feet", "One leg or a narrow base", "Unstable or moving", "One limb holds your body", "Balancing upside down"] },
  mobility: { name: "Flexibility", steps: ["Everyday range", "Slight stretch", "Deep squat or arms overhead", "Clearly above average", "Specialist", "Extreme"] },
};

export const RUBRIC_VERSION = 1;
const WEIGHTS: DifficultyScores = { strength: 3, skill: 2, stability: 1.5, mobility: 1 };
/** Lowest score out of 100 for each tier. */
const FLOORS: Record<Tier, number> = { iron: 0, bronze: 14, silver: 24, gold: 34, platinum: 44, diamond: 56, master: 68, legendary: 82 };

export function difficultyScore(scores: DifficultyScores) {
  const parts = Object.keys(WEIGHTS) as (keyof DifficultyScores)[];
  const most = parts.reduce((sum, part) => sum + WEIGHTS[part] * 5, 0);
  return Math.round((parts.reduce((sum, part) => sum + WEIGHTS[part] * scores[part], 0) / most) * 100);
}

export function difficultyTier(scores: DifficultyScores): Tier {
  const score = difficultyScore(scores);
  return TIERS.findLast((tier) => score >= FLOORS[tier]) ?? "iron";
}

export const tierIndex = (tier: Tier) => TIERS.indexOf(tier);
export const tierName = (tier: Tier) => tier[0]!.toUpperCase() + tier.slice(1);
