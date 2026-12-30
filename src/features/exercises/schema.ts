import { z } from "zod";
import { EQUIPMENT_IDS, JOINT_IDS, loadTypeOf, MUSCLE_IDS, PATTERNS } from "./catalog";
import { difficultyScore, difficultyTier } from "./difficulty";

const score = z.number().int().min(0).max(5);
const text = (max: number) => z.string().trim().min(1).max(max);
const known = new Set<string>(EQUIPMENT_IDS);

/** One schema for starter data, exercises people add, and drafts from the coach. */
export const exerciseSchema = z
  .object({
    name: text(60),
    aliases: z.array(text(60)).max(12),
    primary: z.array(z.enum(MUSCLE_IDS)).min(1).max(4),
    secondary: z.array(z.enum(MUSCLE_IDS)).max(6),
    pattern: z.enum(PATTERNS),
    needs: z.array(z.string().refine((need) => need.split("/").every((item) => known.has(item)), "Unknown equipment")).max(5),
    strength: score,
    skill: score,
    stability: score,
    mobility: score,
    timed: z.boolean(),
    perSide: z.boolean(),
    low: z.number().int().min(1).max(300),
    high: z.number().int().min(1).max(600),
    joints: z.array(z.enum(JOINT_IDS)),
    instructions: text(600),
    mistakes: z.array(text(160)).min(1).max(5),
  })
  .refine((exercise) => exercise.low <= exercise.high, { message: "The lower number must come first", path: ["low"] })
  .refine((exercise) => !exercise.secondary.some((muscle) => exercise.primary.includes(muscle)), { message: "A muscle can't be both main and helper", path: ["secondary"] });
export type ExerciseInput = z.infer<typeof exerciseSchema>;

/** Values worked out from the entry, never typed in by hand. */
export function derive(exercise: { needs: string[]; strength: number; skill: number; stability: number; mobility: number }) {
  return { loadType: loadTypeOf(exercise.needs), score: difficultyScore(exercise), tier: difficultyTier(exercise) };
}

/** Reads the "Add exercise" form. Names of fields match the schema, so its messages land beside the right question. */
export function readExerciseForm(entries: Record<string, string[]>) {
  const one = (name: string) => entries[name]?.[0]?.trim() ?? "";
  const split = (name: string, by: RegExp) => one(name).split(by).map((part) => part.trim()).filter(Boolean);
  const number = (name: string) => (one(name) ? Number(one(name)) : NaN);
  const primary = entries.primary ?? [];
  const result = exerciseSchema.safeParse({
    name: one("name").replace(/\s+/g, " "), aliases: split("aliases", /[,\n]/), primary, secondary: (entries.secondary ?? []).filter((muscle) => !primary.includes(muscle)), pattern: one("pattern"), needs: entries.needs ?? [],
    strength: number("strength"), skill: number("skill"), stability: number("stability"), mobility: number("mobility"), timed: one("timed") === "yes", perSide: one("perSide") === "yes",
    low: number("low"), high: number("high"), joints: entries.joints ?? [], instructions: one("instructions"), mistakes: split("mistakes", /\n/),
  });
  if (result.success) return { data: result.data, errors: null };
  const errors: Record<string, string> = {};
  for (const issue of result.error.issues) errors[String(issue.path[0])] ??= MESSAGES[String(issue.path[0])] ?? issue.message;
  if (!errors.low && errors.high) errors.low = errors.high;
  if (errors.low && number("low") > number("high")) errors.low = "The lower number must come first.";
  return { data: null, errors };
}
const MESSAGES: Record<string, string> = {
  name: "Give it a name of up to 60 letters.", aliases: "Up to 12 other names, each 60 letters or fewer.", primary: "Choose 1 to 4 main muscles.", secondary: "Choose up to 6 helper muscles.", pattern: "Choose the closest movement.",
  needs: "Choose up to 5 pieces of equipment.", low: "Enter whole numbers, such as 8 and 12.", instructions: "Write how to do it, in up to 600 letters.", mistakes: "Write 1 to 5 mistakes, one on each line.",
};
