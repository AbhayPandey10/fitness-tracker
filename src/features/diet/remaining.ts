import { addUp, build, rounded, takeAway } from "./sums";
import type { Logged, Nutrients, Slot, Targets } from "./types";

/** A meal is never made smaller or larger than this part of its normal size, however the day went. */
const LEAST = 0.6;
const MOST = 1.5;
/** How much of a skipped meal the later ones make up for. */
const CATCH_UP = 0.5;
/** Missing protein is made up mostly at the next meal, because it is hard to fit in late in the day. */
const PROTEIN_FIRST = 1.5;

/** The normal size of one meal time, before anything is logged. */
export const normalFor = (targets: Nutrients, slot: Slot) => build((key) => targets[key] * slot.share);

/**
 * What is left of the day, which is below zero when the person is over, and what this meal should aim for.
 * Anything over or under is shared by the meals still to come, in proportion to their size.
 */
export function remainingFor(targets: Targets, logs: Logged[], slots: Slot[], slotId: string): { day: Nutrients; slot: Nutrients } {
  const day = takeAway(targets, addUp(logs.map((log) => log.nutrients)));
  const slot = slots.find(({ id }) => id === slotId);
  if (!slot) return { day, slot: build(() => 0) };
  const logged = (id: string) => logs.some((log) => log.slot === id);
  // Something extra at a meal that was already logged tops it up, or is a small addition to a full one. A coffee is not a breakfast.
  const had = logs.filter((log) => log.slot === slotId && log.status !== "skipped");
  const share = had.length ? Math.max(slot.share / 2, slot.share - addUp(had.map((log) => log.nutrients)).kcal / targets.kcal) : slot.share;
  const open = slots.filter(({ id }) => id !== slotId && !logged(id)).reduce((sum, item) => sum + item.share, 0) + share;
  const skipped = slots.filter(({ id }) => id !== slotId && logs.some((log) => log.slot === id && log.status === "skipped")).reduce((sum, item) => sum + item.share, 0);
  const want = build((key) => {
    const left = day[key] - targets[key] * skipped * (1 - CATCH_UP);
    const even = open > 0 && targets[key] > 0 ? left / (targets[key] * open) : 1;
    const size = key === "protein" && even > 1 && open > share ? 1 + (even - 1) * PROTEIN_FIRST : even;
    return targets[key] * share * Math.max(LEAST, Math.min(MOST, size));
  });
  return { day, slot: rounded(want) };
}

/** The energy to show for a meal time, rounded to 10: what its options are built for, or its normal share once something is logged. */
export function aimFor(targets: Targets, logs: Logged[], slots: Slot[], slot: Slot): number {
  const { kcal } = logs.some((log) => log.slot === slot.id) ? normalFor(targets, slot) : remainingFor(targets, logs, slots, slot.id).slot;
  return Math.round(kcal / 10) * 10;
}
