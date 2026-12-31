// Loads the starter library. Safe to run again: it updates shared exercises, foods and meals and never touches ones people added.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { PrismaPg } from "@prisma/adapter-pg";
import { parseFoods, parseMeals } from "../src/features/diet/parse";
import { parseExercises } from "../src/features/exercises/parse";
import { PrismaClient } from "../src/generated/prisma/client";
import media from "./data/media.json";

if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

const exercises = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
const ids = exercises.map((exercise) => exercise.id);
const foods = parseFoods(readFileSync("prisma/data/foods.txt", "utf8"));
const mealFiles = readdirSync("prisma/data/meals").filter((file) => file.endsWith(".txt")).sort();
const meals = mealFiles.flatMap((file) => {
  try {
    return parseMeals(readFileSync(`prisma/data/meals/${file}`, "utf8"), foods);
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : error}`);
  }
});
const mealIds = meals.map((meal) => meal.id);
const twice = mealIds.find((id, index) => mealIds.indexOf(id) !== index);
if (twice) throw new Error(`Two meals have the id ${twice}.`);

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

await db.$transaction(
  async (tx) => {
    for (const { per100, ...rest } of foods) {
      const food = { ...rest, ...per100 };
      await tx.food.upsert({ where: { id: food.id }, create: food, update: { ...food, archivedAt: null } });
    }
    for (const { id, name, cuisine, slots, minutes, ahead, steps, portion, least, most, step } of meals) {
      const meal = { id, name, cuisine, slots, minutes, ahead, steps, portion, least, most, step };
      await tx.meal.upsert({ where: { id: meal.id }, create: meal, update: { ...meal, archivedAt: null } });
    }
    await tx.mealIngredient.deleteMany({ where: { mealId: { in: mealIds } } });
    await tx.mealIngredient.createMany({ data: meals.flatMap((meal) => meal.items.map(({ food, grams }, position) => ({ mealId: meal.id, position, foodId: food.id, grams }))) });
    // Removed from the files: no longer offered, but kept because logs and shopping lists may point at them.
    const gone = { ownerId: null, archivedAt: null };
    await tx.meal.updateMany({ where: { ...gone, id: { notIn: mealIds } }, data: { archivedAt: new Date() } });
    await tx.food.updateMany({ where: { ...gone, id: { notIn: foods.map((food) => food.id) } }, data: { archivedAt: new Date() } });
  },
  { timeout: 60_000 },
);
console.log(`Loaded ${exercises.length} exercises, ${Object.keys(media.strips).length} with figures, ${foods.length} foods and ${meals.length} meals.`);
await db.$disconnect();
