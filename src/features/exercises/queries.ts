import "server-only";
import { cache } from "react";
import { loadPlanInput } from "@/features/plan/context";
import type { LibraryExercise } from "@/features/plan/types";
import { db } from "@/lib/db";
import type { Day } from "@/lib/days";
import { canDo, type Muscle } from "./catalog";
import type { Tier } from "./difficulty";
import type { LibraryRow } from "./library";

const visible = (userId: string) => ({ OR: [{ ownerId: null }, { ownerId: userId }] });

/** Every exercise the person can use, with a light row for each. Their own archived ones are marked. */
export async function listExercises(userId: string): Promise<LibraryRow[]> {
  const [rows, equipment] = await Promise.all([
    db().exercise.findMany({ where: { AND: [visible(userId), { OR: [{ archivedAt: null }, { ownerId: userId }] }] }, orderBy: { name: "asc" }, include: { media: { select: { kind: true, src: true, frames: true }, take: 1 } } }),
    db().userEquipment.findMany({ where: { userId }, select: { item: true, location: true } }),
  ]);
  const places = ["home", "gym"].map((place) => new Set(equipment.filter((item) => item.location === place).map((item) => item.item)));
  return rows.map((row) => ({
    id: row.id, name: row.name, aliases: row.aliases, primary: row.primary as Muscle[], tier: row.tier as Tier, score: row.score, staple: row.staple,
    media: row.media[0], mine: row.ownerId === userId, archived: Boolean(row.archivedAt), fits: places.some((have) => canDo(row.needs, have)),
  }));
}

/** One shared exercise or one of the person's own. Someone else's is simply not found. */
export const getExercise = cache(async (userId: string, id: string) => {
  const row = await db().exercise.findFirst({ where: { id, ...visible(userId) }, include: { media: { select: { kind: true, src: true, frames: true } } } });
  return row && { ...(row as unknown as LibraryExercise), ...{ aliases: row.aliases, instructions: row.instructions, mistakes: row.mistakes, media: row.media, strength: row.strength, skill: row.skill, stability: row.stability, mobility: row.mobility }, mine: row.ownerId === userId, archived: Boolean(row.archivedAt) };
});
export type ExerciseDetail = NonNullable<Awaited<ReturnType<typeof getExercise>>>;

export const planInputOf = (userId: string, today: Day) => loadPlanInput(db(), userId, today);
