import { z } from "zod";
import { EQUIPMENT_IDS, JOINT_IDS, MUSCLE_IDS, PATTERNS } from "./catalog";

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
