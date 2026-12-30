import { z } from "zod";
import { EQUIPMENT, EQUIPMENT_IDS, JOINT_IDS, MUSCLE_GROUPS, type Equipment } from "@/features/exercises/catalog";
import { EXPERIENCE, GOALS, MINUTES, type Experience, type Goal } from "@/features/plan/options";
import { ACTIVITY, ALLERGIES, BUDGETS, COOKING_MINUTES, CUISINES, DIETS, LOCATIONS, PHYSIQUES } from "./options";

const keys = <T extends string>(options: Record<T, unknown>) => Object.keys(options) as [T, ...T[]];
const choice = <T extends string>(options: Record<T, unknown>) => z.enum(keys(options), "Choose one");
const number = (label: string, min: number, max: number, unit = "") =>
  z.preprocess((value) => (typeof value === "string" ? Number(value.trim().replace(",", ".") || Number.NaN) : value), z.number(`Enter your ${label}`).min(min, `Enter a ${label} from ${min} to ${max}${unit}`).max(max, `Enter a ${label} from ${min} to ${max}${unit}`));
const optional = <T extends z.ZodType>(schema: T) => z.preprocess((value) => (value === "" || value === undefined || value === null ? null : value), schema.nullable());
const kg = z.array(z.number().min(0.5).max(100)).max(20);
const at = (place: "home" | "gym") => EQUIPMENT_IDS.filter((item) => (EQUIPMENT[item].where as readonly string[]).includes(place));

/** Every answer in metric units, whichever units were typed. */
const shapes = {
  you: z.object({
    units: z.enum(["METRIC", "IMPERIAL"]),
    age: number("age", 14, 90).pipe(z.number().int("Enter your age in whole years")),
    sex: z.enum(["MALE", "FEMALE"], "Choose one"),
    heightCm: number("height", 120, 230, " cm"),
    weightKg: number("weight", 30, 300, " kg"),
  }),
  shape: z.object({ physique: choice(PHYSIQUES), waistCm: optional(number("waist", 40, 200, " cm")), bodyFatPct: optional(number("body fat", 3, 60, "%")) }),
  goal: z.object({ goal: choice(GOALS), priorityGroups: z.array(z.enum(MUSCLE_GROUPS)).max(3, "Choose up to 3, so the extra work stays meaningful"), targetWeightKg: optional(number("target weight", 30, 300, " kg")) }),
  level: z.object({ experience: choice(EXPERIENCE), activity: choice(ACTIVITY) }),
  week: z.object({
    days: z.array(z.coerce.number().int().min(1).max(7)).min(1, "Choose at least one day"),
    minutes: z.coerce.number("Choose one").refine((value) => (MINUTES as readonly number[]).includes(value), "Choose one"),
  }),
  place: z.object({
    location: choice(LOCATIONS),
    gymDays: z.array(z.coerce.number().int().min(1).max(7)),
    home: z.array(z.enum(at("home") as [Equipment, ...Equipment[]])),
    gym: z.array(z.enum(at("gym") as [Equipment, ...Equipment[]])),
    kg: z.object({ band: kg, dumbbells: kg, kettlebell: kg }),
  }),
  limits: z.object({ limitations: z.array(z.enum(JOINT_IDS)), avoid: z.array(z.string().max(60)).max(50) }),
  food: z.object({
    dietType: choice(DIETS),
    eggs: z.boolean(),
    dairy: z.boolean(),
    allergies: z.array(z.enum(keys(ALLERGIES))),
    dislikes: z.array(z.string().trim().min(1).max(40)).max(40, "Use 40 foods or fewer"),
  }),
  meals: z.object({
    cuisines: z.array(z.enum(keys(CUISINES))).min(1, "Choose at least one"),
    mealsPerDay: z.coerce.number("Choose one").int().min(3, "Choose one").max(6, "Choose one"),
    cookingMinutes: z.coerce.number("Choose one").refine((value) => (COOKING_MINUTES as readonly number[]).includes(value), "Choose one"),
    budget: choice(BUDGETS),
  }),
};

export type StepId = keyof typeof shapes;
export const STEPS = Object.keys(shapes) as StepId[];
export type Answers = { [K in StepId]: z.infer<(typeof shapes)[K]> };
export type Draft = Partial<Answers>;
export type Entries = Record<string, string[]>;
export type Errors = Record<string, string>;

export const isStep = (value: string): value is StepId => (STEPS as string[]).includes(value);
/** The first step without a saved answer, or the last one when everything is answered. */
export const nextOpenStep = (draft: Draft): StepId => STEPS.find((step) => !draft[step]) ?? STEPS.at(-1)!;

export const bmi = (weightKg: number, heightCm: number) => weightKg / (heightCm / 100) ** 2;
const HEALTHY_BMI = 18.5;
export const lowestTarget = (heightCm: number) => Math.ceil(HEALTHY_BMI * (heightCm / 100) ** 2);

const KG_PER_LB = 0.45359237;
const CM_PER_IN = 2.54;
const round = (value: number, places = 1) => Math.round(value * 10 ** places) / 10 ** places;
export const toLb = (weight: number) => round(weight / KG_PER_LB);
export const toInches = (cm: number) => round(cm / CM_PER_IN);

const parseNumber = (text: string | undefined) => (text?.trim() ? Number(text.trim().replace(",", ".")) : Number.NaN);
const split = (text: string | undefined) => (text ?? "").split(/[,;\n]/).map((part) => part.trim()).filter(Boolean);
const convert = (text: string | undefined, factor: number) => (text?.trim() ? String(round(parseNumber(text) * factor, 2)) : "");

/** Turns submitted form fields into plain values for the step's schema. */
function read(step: StepId, form: Entries, draft: Draft): Record<string, unknown> {
  const one = (name: string) => form[name]?.[0];
  const many = (name: string) => form[name] ?? [];
  const imperial = (step === "you" ? one("units") : draft.you?.units) === "IMPERIAL";
  const weight = (name: string) => (imperial ? convert(one(name), KG_PER_LB) : one(name));
  switch (step) {
    case "you": {
      const inches = parseNumber(one("feet")) * 12 + (parseNumber(one("inches")) || 0);
      return { ...Object.fromEntries(["units", "age", "sex"].map((name) => [name, one(name)])), heightCm: imperial ? round(inches * CM_PER_IN) : one("heightCm"), weightKg: imperial ? convert(one("weightLb"), KG_PER_LB) : one("weightKg") };
    }
    case "shape":
      return { physique: one("physique"), waistCm: imperial ? convert(one("waistCm"), CM_PER_IN) : one("waistCm"), bodyFatPct: one("bodyFatPct") };
    case "goal":
      return { goal: one("goal"), priorityGroups: many("priorityGroups"), targetWeightKg: weight("targetWeightKg") };
    case "level":
      return { experience: one("experience"), activity: one("activity") };
    case "week":
      return { days: many("days"), minutes: one("minutes") };
    case "place": {
      const amounts = (name: string) => split(one(`kg.${name}`)).map(parseNumber);
      return { location: one("location"), gymDays: many("gymDays"), home: many("home"), gym: many("gym"), kg: { band: amounts("band"), dumbbells: amounts("dumbbells"), kettlebell: amounts("kettlebell") } };
    }
    case "limits":
      return { limitations: many("limitations"), avoid: many("avoid") };
    case "food": {
      const diet = one("dietType");
      const vegan = diet === "vegan";
      const allergies = many("allergies");
      // An allergy always wins over a preference.
      return { dietType: diet, eggs: !vegan && !allergies.includes("egg") && one("eggs") === "yes", dairy: !vegan && !allergies.includes("milk") && one("dairy") === "yes", allergies, dislikes: split(one("dislikes")) };
    }
    case "meals":
      return { cuisines: many("cuisines"), mealsPerDay: one("mealsPerDay"), cookingMinutes: one("cookingMinutes"), budget: one("budget") };
  }
}

/** Rules that need more than one answer. Weight loss is never planned for under-18s or anyone underweight. */
export function crossCheck(draft: Draft): { step: StepId; errors: Errors } | null {
  const { you, goal, week, place } = draft;
  if (you && goal) {
    const noLoss = you.age < 18 || bmi(you.weightKg, you.heightCm) < HEALTHY_BMI;
    if (noLoss && goal.goal === "fat_loss") {
      return { step: "goal", errors: { goal: you.age < 18 ? "This app doesn't plan weight loss for under-18s. Choose another goal, and talk to a doctor if your weight worries you." : "You're already light for your height, so this app won't plan weight loss. Choose another goal." } };
    }
    const target = goal.targetWeightKg;
    if (target !== null && noLoss && target < you.weightKg) return { step: "goal", errors: { targetWeightKg: "Choose a target at or above your current weight, or leave it empty." } };
    if (target !== null && bmi(target, you.heightCm) < HEALTHY_BMI) {
      const lowest = lowestTarget(you.heightCm);
      return { step: "goal", errors: { targetWeightKg: `That is below a healthy weight for your height. Choose ${you.units === "IMPERIAL" ? `${Math.ceil(toLb(lowest))} lb` : `${lowest} kg`} or more.` } };
    }
  }
  if (week && place?.location === "both") {
    const gymDays = place.gymDays.filter((day) => week.days.includes(day));
    if (!gymDays.length || gymDays.length === week.days.length) return { step: "place", errors: { gymDays: "Choose which of your training days are at the gym. Leave at least one for home." } };
  }
  return null;
}

export function checkStep<S extends StepId>(step: S, form: Entries, draft: Draft): { ok: true; value: Answers[S] } | { ok: false; errors: Errors } {
  const result = shapes[step].safeParse(read(step, form, draft));
  if (!result.success) {
    const errors: Errors = {};
    for (const issue of result.error.issues) errors[String(issue.path[0] === "kg" ? `kg.${String(issue.path[1])}` : issue.path[0])] ??= issue.path[0] === "kg" ? "Use numbers in kg, separated by commas" : issue.message;
    return { ok: false, errors };
  }
  const value = result.data as Answers[S];
  const crossed = crossCheck({ ...draft, [step]: value });
  return crossed?.step === step ? { ok: false, errors: crossed.errors } : { ok: true, value };
}

/** Saved answers may be from an older version of these questions, so anything that no longer fits is asked again. */
export function readDraft(saved: unknown): Draft {
  const draft: Record<string, unknown> = {};
  if (saved && typeof saved === "object") {
    for (const step of STEPS) {
      const result = shapes[step].safeParse((saved as Record<string, unknown>)[step]);
      if (result.success) draft[step] = result.data;
    }
  }
  return draft as Draft;
}
export const isComplete = (draft: Draft): draft is Answers => STEPS.every((step) => draft[step]);
export type { Experience, Goal };
