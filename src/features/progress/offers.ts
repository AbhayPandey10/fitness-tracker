import { tierIndex } from "@/features/exercises/difficulty";
import { neighbours } from "@/features/exercises/ladder";
import { isAllowed, LEVEL_CAP } from "@/features/plan/engine";
import type { LibraryExercise, PlanInput, Place } from "@/features/plan/types";
import type { Offer } from "./types";

type Context = { input: PlanInput; place: Place; /** Already in the same workout */ exclude: ReadonlySet<string>; /** Turned down lately */ declined: ReadonlySet<string> };
export const offerKey = (from: string, to: string) => `${from}>${to}`;

/** The next version up or down that the person can do with what they have. Never more than a small step, and never past what suits their level. */
export function findOffer(direction: Offer["direction"], from: LibraryExercise, library: readonly LibraryExercise[], { input, place, exclude, declined }: Context): Offer | null {
  const have = new Set(input.equipment[place]);
  const level = tierIndex(from.tier);
  const cap = Math.max(LEVEL_CAP[input.experience] - (input.age >= 60 ? 1 : 0), level);
  const fits = library.filter((other) => other.id !== from.id && !exclude.has(other.id) && !declined.has(offerKey(from.id, other.id)) && isAllowed(other, input, have) && tierIndex(other.tier) <= cap);
  const linked = direction === "harder"
    // Several exercises can build on one. The smallest step comes first.
    ? fits.filter((other) => other.easierId === from.id && other.score >= from.score).sort((a, b) => a.score - b.score || b.staple - a.staple || a.id.localeCompare(b.id))[0]
    : fits.find((other) => other.id === from.easierId);
  const close = fits.filter((other) => Math.abs(tierIndex(other.tier) - level) <= 1 && other.timed === from.timed);
  const to = linked && Math.abs(tierIndex(linked.tier) - level) <= 2 ? linked : neighbours({ ...from, easierId: null }, close)[direction];
  if (!to) return null;
  const reason = direction === "harder" ? "You reached the top of the range twice, so you're ready for the next step." : "You were below the range twice. This builds the same strength from an easier start.";
  return { direction, from: from.id, fromName: from.name, to: to.id, toName: to.name, tier: to.tier, reason };
}
