import type { ACTIVITY, PHYSIQUES } from "@/features/onboarding/options";
import { bmi } from "@/features/onboarding/steps";
import type { Experience, Goal } from "@/features/plan/options";
import type { Targets } from "./types";

export type Person = {
  sex: "MALE" | "FEMALE"; age: number; heightCm: number; weightKg: number; physique: keyof typeof PHYSIQUES;
  goal: Goal; targetWeightKg: number | null; experience: Experience; activity: keyof typeof ACTIVITY; trainingDays: number; minutes: number;
  /** Set once they arrived at their target weight, and from which side: by losing ("less") or by gaining ("more"). */
  reached?: "less" | "more";
  /** Set once they were too light for a deficit, until they are clearly above that weight again. */
  light?: boolean;
};
export type Step = { label: string; value: string; detail: string };
export type WorkedOut = { targets: Targets; working: Step[]; notes: string[] };

/** Energy in a kilo of body weight. The usual estimate; real change is slower over time. */
export const KCAL_PER_KG = 7700;
export const LEAST_HEALTHY_BMI = 18.5;
/** Below this nobody is given less than they use, so a deficit ends well before someone is underweight. */
export const LEAST_BMI_TO_LOSE = 20;
const FULL_AGE = 18;
const LEAST_KCAL = { MALE: 1500, FEMALE: 1200 } as const;
/** Part of body weight that may be lost in a week. */
const FASTEST_LOSS = 0.007;
/** A deficit is never more than this part of maintenance. */
const DEEPEST = 0.2;
/** Part of body weight to gain in a week. Newer lifters can use more. */
const GAIN: Record<Experience, number> = { new: 0.004, some: 0.0035, steady: 0.003, advanced: 0.0025 };
/** Daily life without training. */
const DAILY: Record<Person["activity"], number> = { sitting: 1.3, light: 1.42, active: 1.58, very_active: 1.75 };
const PER_TRAINING_DAY = 0.025;
const PROTEIN: Record<Goal, number> = { v_taper: 1.8, muscle: 1.8, fat_loss: 2, strength: 1.8, fitness: 1.6 };

const whole = (value: number) => Math.round(value).toLocaleString("en-GB");
const kcalText = (value: number) => `${whole(value)} kcal`;
/** Rounding up keeps every lower limit true. The tiny step back ignores computer rounding. */
const upTo10 = (value: number) => Math.ceil(value / 10 - 1e-6) * 10;

/** Energy at rest, by Mifflin-St Jeor. */
export const restingKcal = ({ sex, age, heightCm, weightKg }: Pick<Person, "sex" | "age" | "heightCm" | "weightKg">) => 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === "MALE" ? 5 : -161);
export const activityFactor = ({ activity, trainingDays, minutes }: Pick<Person, "activity" | "trainingDays" | "minutes">) =>
  Math.min(1.95, DAILY[activity] + PER_TRAINING_DAY * Math.min(7, trainingDays) * Math.max(0.5, Math.min(1.5, minutes / 45)));
export const maintenanceKcal = (person: Person) => restingKcal(person) * activityFactor(person);

/** Under-18s and light people are never given less than they use. */
export const mayLose = (person: Person) => person.age >= FULL_AGE && !person.light && bmi(person.weightKg, person.heightCm) >= LEAST_BMI_TO_LOSE;

/** Protein and fat needs grow with lean weight, so weight above a BMI of 25 counts for half, and above 30 for a quarter. */
export function referenceWeight({ weightKg, heightCm }: Pick<Person, "weightKg" | "heightCm">) {
  const at = (mass: number) => mass * (heightCm / 100) ** 2;
  return Math.min(weightKg, at(25)) + 0.5 * Math.max(0, Math.min(weightKg, at(30)) - at(25)) + 0.25 * Math.max(0, weightKg - at(30));
}

/** With little energy to share out, protein and then fat go down to their own lower limits before carbs go below this. */
const LEAST_CARBS = 100;
/** Grams for each kg of reference weight, however little energy there is. */
const LEAST_PROTEIN = 1.6;
const LEAST_FAT = 0.8;

/** The least energy a day this person can be given, whatever the goal or a review says. */
export function floorKcal(person: Person) {
  const maintenance = maintenanceKcal(person);
  // Small older people get a smaller deficit, so the least protein and fat still leave room for carbs.
  const roomy = referenceWeight(person) * (LEAST_PROTEIN * 4 + LEAST_FAT * 9) + LEAST_CARBS * 4;
  const lowest = Math.max(restingKcal(person), LEAST_KCAL[person.sex], Math.min(maintenance, roomy));
  return upTo10(mayLose(person) ? Math.max(lowest, maintenance * (1 - DEEPEST), maintenance - (person.weightKg * FASTEST_LOSS * KCAL_PER_KG) / 7) : Math.max(lowest, maintenance));
}

/** Energy to add to or take from maintenance each day, and why. */
export function goalChange(person: Person): { kcal: number; why: string } {
  const { goal, physique, weightKg, targetWeightKg, experience } = person;
  const maintenance = maintenanceKcal(person);
  const mass = bmi(weightKg, person.heightCm);
  const gain = (rate: number, why: string) => ({ kcal: (weightKg * rate * KCAL_PER_KG) / 7, why });
  const stay = (why: string) => ({ kcal: 0, why });
  if (mass < LEAST_HEALTHY_BMI) return gain(GAIN.advanced, "You're light for your height, so this adds a little to gain weight slowly");
  if (person.reached) return stay("You're at your target weight, so this keeps you there");
  const wantsLess = targetWeightKg !== null && targetWeightKg < weightKg - 0.5;
  const wantsMore = targetWeightKg !== null && targetWeightKg > weightKg + 0.5;
  const lose = (part: number, why: string) => (mayLose(person) ? { kcal: -maintenance * part, why } : stay(person.age < FULL_AGE ? "Under 18 the app never plans to eat less than you use" : "You're light already, so the app doesn't plan to eat less than you use"));
  const arrived = targetWeightKg !== null && !wantsLess;
  switch (goal) {
    case "fat_loss":
      if (arrived) return stay("You're at your target weight, so this keeps you there");
      return mass < 22 ? lose(0.08, "You're fairly light already, so only a little less than you use") : lose(0.17, "Less than you use, at a pace that keeps muscle");
    case "v_taper":
      if (arrived && (physique === "heavier" || mass >= 27)) return stay("You're at your target weight, so this keeps you there");
      if (physique === "heavier" || mass >= 27) return lose(0.12, "A little less than you use, while training builds your shoulders and back");
      if (physique === "slim" || (wantsMore && physique !== "slim_belly")) return gain(GAIN.advanced, "A little more than you use, to build muscle slowly");
      return stay("Around what you use. Training and protein change your shape without a strict diet");
    case "muscle":
    case "strength":
      if (wantsLess) return stay("Your target weight is lower, so this stays around what you use while you train");
      if (physique === "heavier" || mass >= 27) return stay("Around what you use. That is enough to build muscle at your weight");
      return gain(goal === "muscle" ? GAIN[experience] : GAIN.advanced, "A little more than you use, to build muscle without much fat");
    case "fitness":
      if (wantsLess && mass >= 25) return lose(0.1, "A little less than you use, towards your target weight");
      return wantsMore && mass < 25 ? gain(GAIN.advanced, "A little more than you use, towards your target weight") : stay(arrived ? "You're at your target weight, so this keeps you there" : "Around what you use, to stay at your weight");
  }
}

function split(person: Person, kcal: number): { targets: Targets; working: Step[] } {
  const weight = referenceWeight(person);
  const usualFat = Math.max(LEAST_FAT * weight, (0.27 * kcal) / 9);
  const usualProtein = Math.min(kcal < maintenanceKcal(person) - 50 ? 2 : PROTEIN[person.goal], (0.3 * kcal) / 4 / weight);
  const perKg = Math.max(LEAST_PROTEIN, Math.min(usualProtein, (kcal - LEAST_CARBS * 4 - usualFat * 9) / 4 / weight));
  const protein = Math.ceil(weight * perKg);
  const fat = Math.ceil(Math.max(LEAST_FAT * weight, (0.2 * kcal) / 9, Math.min(usualFat, (kcal - LEAST_CARBS * 4 - protein * 4) / 9)));
  const carbs = Math.max(0, Math.round((kcal - protein * 4 - fat * 9) / 4));
  const fibre = Math.round((14 * kcal) / 1000);
  const waterMl = Math.round(Math.max(1500, Math.min(4000, person.weightKg * 35)) / 50) * 50;
  const each = Math.abs(weight - person.weightKg) < 0.5 ? "of body weight" : `of ${whole(weight)} kg, because needs follow lean weight more than total weight`;
  return {
    targets: { kcal, protein, carbs, fat, fibre, waterMl },
    working: [
      { label: "Protein", value: `${protein} g`, detail: `${perKg.toFixed(1)} g for each kg ${each}, to build and keep muscle` },
      { label: "Fat", value: `${fat} g`, detail: `${whole((fat * 900) / kcal)}% of your energy, and at least 0.8 g for each kg` },
      { label: "Carbs", value: `${carbs} g`, detail: "The rest of your energy, to fuel training and your day" },
      { label: "Fibre", value: `${fibre} g`, detail: "About 14 g for every 1,000 kcal" },
      { label: "Water", value: `${Number((waterMl / 1000).toFixed(2))} litres`, detail: "About 35 ml for each kg, between 1.5 and 4 litres. Drink more in heat or long sessions" },
    ],
  };
}

const ACTIVITY_TEXT: Record<Person["activity"], string> = { sitting: "mostly sitting", light: "lightly active", active: "active", very_active: "very active" };
function basis(person: Person): Step[] {
  const { trainingDays: days } = person;
  return [
    { label: "Energy at rest", value: kcalText(restingKcal(person)), detail: "From your age, height, weight and sex, with the Mifflin-St Jeor formula" },
    { label: "Energy you use in a day", value: kcalText(maintenanceKcal(person)), detail: `At rest × ${activityFactor(person).toFixed(2)}: ${ACTIVITY_TEXT[person.activity]}, plus ${days} training ${days === 1 ? "day" : "days"} a week` },
  ];
}
function notesFor(person: Person): string[] {
  return [
    "These are estimates. Real needs often differ by 10% or more, so the app checks them against your weight every two weeks or so.",
    ...(person.age < FULL_AGE ? ["You're under 18 and may still be growing, so your target is never below what you use."] : []),
    ...(bmi(person.weightKg, person.heightCm) < LEAST_HEALTHY_BMI ? ["You're light for your height. It's worth asking a doctor for a check-up, so you get the right support while you train."] : []),
    "This isn't medical advice. If you're pregnant, breastfeeding, have a health condition or a history of eating problems, ask a doctor or dietitian what suits you.",
  ];
}

/** Daily targets from what is known about a person, with each step in plain words. */
export function workOutTargets(person: Person): WorkedOut {
  const { kcal: change, why } = goalChange(person);
  const wanted = upTo10(maintenanceKcal(person) + change);
  const floor = floorKcal(person);
  const kcal = Math.max(wanted, floor);
  const { targets, working } = split(person, kcal);
  return {
    targets,
    working: [
      ...basis(person),
      { label: "Your goal", value: Math.abs(change) < 1 ? "No change" : `${change > 0 ? "+" : "−"}${kcalText(Math.abs(change))}`, detail: why },
      ...(floor > wanted ? [{ label: "Lower limit", value: kcalText(floor), detail: "The app never goes below this, so your body gets what it needs" }] : []),
      { label: "Your daily energy", value: kcalText(kcal), detail: "Rounded up to the next 10" },
      ...working,
    ],
    notes: notesFor(person),
  };
}

/** The same person with energy chosen by a review. The lower limit still holds. */
export function withEnergy(person: Person, energy: number, detail: string): WorkedOut {
  const kcal = Math.max(upTo10(energy), floorKcal(person));
  const { targets, working } = split(person, kcal);
  return { targets, working: [...basis(person), { label: "Your daily energy", value: kcalText(kcal), detail }, ...working], notes: notesFor(person) };
}
