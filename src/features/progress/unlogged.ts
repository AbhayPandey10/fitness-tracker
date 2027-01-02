import type { LoadType } from "@/features/exercises/catalog";
import { loadLabel } from "@/features/exercises/load-label";
import { RATINGS } from "@/features/ranks/config";
import type { Unlogged } from "./load";

/** What an exercise lifts besides the weight people type, with the same numbers as the ranks. Null when they type all of it. */
export function unloggedOf(exercise: { exerciseId: string; name: string; loadType: LoadType }): Unlogged | null {
  const kind = loadLabel(exercise)?.kind;
  const rating = RATINGS[exercise.exerciseId];
  if (!rating || rating.steps) return null;
  return kind === "plates" && rating.bar ? { bar: rating.bar } : kind === "added" && rating.body ? { body: rating.body } : null;
}
