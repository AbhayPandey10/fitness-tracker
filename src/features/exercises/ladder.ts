import { tierIndex, type Tier } from "./difficulty";

type Step = { id: string; pattern: string; primary: string[]; tier: Tier; score: number; easierId: string | null; staple: number };

/** The next step down and up. Uses the saved links first, then the closest match with the same movement and main muscle. */
export function neighbours<T extends Step>(exercise: Step, library: readonly T[]) {
  const level = tierIndex(exercise.tier);
  const alike = library.filter((other) => other.id !== exercise.id && other.pattern === exercise.pattern && other.primary[0] === exercise.primary[0]);
  const nearest = (list: T[]) => list.sort((a, b) => Math.abs(a.score - exercise.score) - Math.abs(b.score - exercise.score) || b.staple - a.staple || a.id.localeCompare(b.id))[0];
  return {
    easier: library.find((other) => other.id === exercise.easierId) ?? nearest(alike.filter((other) => tierIndex(other.tier) < level)),
    harder: library.find((other) => other.easierId === exercise.id) ?? nearest(alike.filter((other) => tierIndex(other.tier) > level)),
  };
}
