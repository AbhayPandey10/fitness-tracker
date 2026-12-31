import type { Logged, Slot } from "./types";

/** In time order. "snack" is always the afternoon one, so a log keeps its meaning when someone changes how many meals they eat. */
export const SLOT_IDS = ["breakfast", "snack-2", "lunch", "snack", "dinner", "snack-3"] as const;
type SlotId = (typeof SLOT_IDS)[number];

/** `until` is the hour after which a meal time that wasn't logged is no longer the next one. */
const TIMES: Record<SlotId, Pick<Slot, "kind" | "name"> & { until: number }> = {
  breakfast: { kind: "breakfast", name: "Breakfast", until: 11 },
  "snack-2": { kind: "snack", name: "Morning snack", until: 12 },
  lunch: { kind: "lunch", name: "Lunch", until: 16 },
  snack: { kind: "snack", name: "Afternoon snack", until: 18 },
  dinner: { kind: "dinner", name: "Dinner", until: 24 },
  "snack-3": { kind: "snack", name: "Evening snack", until: 24 },
};
/** The part of the day's food each meal usually gets. Each row adds up to 1. */
const SHARES: Record<number, Partial<Record<SlotId, number>>> = {
  3: { breakfast: 0.28, lunch: 0.38, dinner: 0.34 },
  4: { breakfast: 0.25, lunch: 0.33, snack: 0.12, dinner: 0.3 },
  5: { breakfast: 0.23, "snack-2": 0.1, lunch: 0.29, snack: 0.11, dinner: 0.27 },
  6: { breakfast: 0.21, "snack-2": 0.1, lunch: 0.26, snack: 0.1, dinner: 0.25, "snack-3": 0.08 },
};

export function slotsFor(mealsPerDay: number): Slot[] {
  const shares = SHARES[Math.max(3, Math.min(6, Math.round(mealsPerDay)))] ?? SHARES[3]!;
  return SLOT_IDS.filter((id) => shares[id]).map((id) => {
    // One snack a day needs no time of day in its name.
    const name = id === "snack" && !shares["snack-2"] ? "Snack" : TIMES[id].name;
    return { id, kind: TIMES[id].kind, name, share: shares[id]! };
  });
}

/** The first meal time without a log after the last logged one. `hour` is the person's own time, or null on other days. */
export function nextSlot(slots: Slot[], logs: Pick<Logged, "slot">[], hour: number | null): string | null {
  const isOpen = (slot: Slot) => !logs.some((log) => log.slot === slot.id);
  const last = slots.findLastIndex((slot) => !isOpen(slot));
  const ahead = slots.slice(last + 1).filter(isOpen);
  const inTime = ahead.filter((slot) => hour === null || hour < TIMES[slot.id as SlotId].until);
  return (inTime[0] ?? ahead.at(-1) ?? slots.find(isOpen))?.id ?? null;
}
