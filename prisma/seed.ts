// Loads the starter library. Safe to run again: it updates shared exercises and never touches ones people added.
import { existsSync, readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { parseExercises } from "../src/features/exercises/parse";
import { PrismaClient } from "../src/generated/prisma/client";
import media from "./data/media.json";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const exercises = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
const ids = exercises.map((exercise) => exercise.id);

await db.$transaction(
  async (tx) => {
    // Links are added last, because an exercise can point to one further down the table.
    for (const row of exercises) {
      const exercise = { ...row, easierId: undefined };
      await tx.exercise.upsert({ where: { id: exercise.id }, create: exercise, update: { ...exercise, archivedAt: null } });
    }
    for (const { id, easierId } of exercises) await tx.exercise.update({ where: { id }, data: { easierId } });
    // Removed from the table: hidden from new plans, but kept because old plans may use it.
    await tx.exercise.updateMany({ where: { ownerId: null, id: { notIn: ids }, archivedAt: null }, data: { archivedAt: new Date() } });
    await tx.exerciseMedia.deleteMany({ where: { exercise: { ownerId: null } } });
    await tx.exerciseMedia.createMany({
      data: Object.entries(media.strips).map(([exerciseId, frames]) => ({ exerciseId, frames, kind: "strip", src: `/figures/exercises/${exerciseId}.webp`, credit: media.credit, licence: media.licence })),
    });
  },
  { timeout: 60_000 },
);
console.log(`Loaded ${exercises.length} exercises, ${Object.keys(media.strips).length} with figures.`);
await db.$disconnect();
