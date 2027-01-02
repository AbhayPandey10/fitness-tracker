import type { MuscleGroup } from "@/features/exercises/catalog";
import { TIERS, tierName } from "@/features/exercises/difficulty";
import { BODY_POWER, LADDER_SHARE, RATINGS, REFERENCE_KG, RULES, THRESHOLDS, type RankSex } from "./config";
import type { Rank } from "./types";

/** From one set to a level: 0 is the start of Iron, 1 Bronze, and 7 to 8 Legendary. */

/**
 * How much more a set of this many reps shows than its load. Up to 12 it is the common 1 + reps / 30, which also leaves room for a clean rep in reserve.
 * Above that each rep adds less, because people differ more and more.
 */
export const repsFactor = (reps: number, kind: keyof typeof RULES.highReps = "weight") => 1 + Math.min(reps, RULES.fullReps) / 30 + Math.max(0, Math.min(reps, RULES.mostReps) - RULES.fullReps) / RULES.highReps[kind];

/** Goes through the points in straight lines, starting at nothing. */
function along(points: readonly (readonly [number, number])[], x: number) {
  let [x0, y0] = [0, 0];
  for (const [x1, y1] of points) {
    if (x < x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    [x0, y0] = [x1, y1];
  }
  return y0;
}

const scaled = (sex: RankSex, group: MuscleGroup, index: number, bodyKg: number) => THRESHOLDS[group][sex][index]! * (bodyKg / REFERENCE_KG[sex]) ** BODY_POWER;
/** The one-rep max in kg that starts a level, 1 to 7. Without a sex it is halfway between the two scales. */
export const needKg = (group: MuscleGroup, level: number, bodyKg: number, sex: RankSex | null) =>
  sex ? scaled(sex, group, level - 1, bodyKg) : Math.sqrt(scaled("MALE", group, level - 1, bodyKg) * scaled("FEMALE", group, level - 1, bodyKg));

/** The same few body weights come up for every set of years of training. */
const scales = new Map<string, readonly (readonly [number, number])[]>();
function scaleOf(group: MuscleGroup, bodyKg: number, sex: RankSex | null) {
  const key = `${group} ${bodyKg} ${sex}`;
  let scale = scales.get(key);
  if (!scale) {
    const needs = Array.from({ length: 7 }, (_, index) => [needKg(group, index + 1, bodyKg, sex), index + 1] as const);
    scale = [...needs, [needs[6]![0] * 1.3, 8]];
    if (scales.size > 2000) scales.clear();
    scales.set(key, scale);
  }
  return scale;
}

/** Legendary goes on to 8 at a third more than it needs, so a strong lift can make up for a weaker one. */
export const levelOfKg = (group: MuscleGroup, kg: number, bodyKg: number, sex: RankSex | null) => along(scaleOf(group, bodyKg, sex), Math.max(0, kg));

type Set = { amount: number; loadKg: number | null };
/** Null when the exercise isn't rated for this muscle or its weight is missing. */
export function setLevel(exerciseId: string, group: MuscleGroup, set: Set, timed: boolean, bodyKg: number, sex: RankSex | null) {
  const rating = RATINGS[exerciseId];
  const factor = rating?.of[group];
  if (!rating || !factor || set.amount <= 0) return null;
  let level: number;
  if (rating.steps) {
    const share = sex ? LADDER_SHARE[sex] : Math.sqrt(LADDER_SHARE.MALE * LADDER_SHARE.FEMALE);
    level = along(rating.steps, set.amount / share);
  } else {
    if (rating.load && set.loadKg === null) return null;
    const share = !rating.women || sex === "MALE" ? 1 : sex ? rating.women : Math.sqrt(rating.women);
    const moved = Math.max(0, (rating.body ?? 0) * share * bodyKg + (rating.load ?? 0) * ((set.loadKg ?? 0) + (rating.bar ?? 0)));
    const kg = moved * repsFactor(timed ? set.amount / RULES.secondsPerRep : set.amount, rating.body ? "body" : "weight") - (rating.minus ?? 0) * bodyKg;
    level = levelOfKg(group, kg * factor, bodyKg, sex);
  }
  return rating.sure === "low" ? Math.min(RULES.lowSureMost, level) : level;
}

const DIVISIONS = ["III", "II", "I"] as const;
/** Steps are counted in thirds of a tier, with a hair of room for rounding. */
const stepOf = (level: number) => Math.min(21, Math.floor(level * 3 + 1e-9));
export function rankOf(level: number): Rank {
  const step = stepOf(level);
  const tier = TIERS[Math.floor(step / 3)]!;
  const division = tier === "legendary" ? null : DIVISIONS[step % 3]!;
  return { tier, division, label: division ? `${tierName(tier)} ${division}` : tierName(tier), level };
}
/** The level where the next division starts, or null at the top. */
export const nextLevel = (level: number) => (stepOf(level) >= 21 ? null : (stepOf(level) + 1) / 3);
export const progressIn = (level: number) => (stepOf(level) >= 21 ? 1 : Math.min(1, Math.max(0, level * 3 - stepOf(level))));
