import { whole } from "./format";
import type { DaySlot } from "./view";

type Chosen = { slot: string; kcal: number } | null | undefined;

/** The energy of each meal time: what was eaten, what is being chosen, and an even share of the rest for later ones. */
export function planDay(slots: DaySlot[], target: number, chosen: Chosen) {
  const parts = slots.map(({ slot, logs }) => ({ slot, state: logs.length ? ("eaten" as const) : slot.id === chosen?.slot ? ("chosen" as const) : ("later" as const), kcal: logs.reduce((sum, log) => sum + log.nutrients.kcal, 0) }));
  const left = Math.max(0, target - parts.reduce((sum, part) => sum + part.kcal, 0) - (chosen?.kcal ?? 0));
  const share = parts.reduce((sum, part) => sum + (part.state === "later" ? part.slot.share : 0), 0);
  return {
    parts: parts.map((part) => ({ ...part, kcal: part.state === "chosen" ? (chosen?.kcal ?? 0) : part.state === "later" && share ? (left * part.slot.share) / share : part.kcal })),
    // With every meal logged, this is what was not eaten.
    spare: share ? 0 : left,
  };
}

/** The day as one bar, cut into its meals. Eaten meals are filled, and the one being chosen shows how much it would take. */
export function DayBar({ slots, target, chosen, small = false }: { slots: DaySlot[]; target: number; chosen?: Chosen; small?: boolean }) {
  const { parts, spare } = planDay(slots, target, chosen);
  return (
    <span className="day-bar" data-small={small || undefined}>
      <span className="sr-only">{parts.map((part) => `${part.slot.name}: ${part.state === "eaten" ? `${whole(part.kcal)} kcal logged` : `about ${whole(part.kcal)} kcal`}`).join(", ")}</span>
      {parts.map((part) => (
        <span key={part.slot.id} aria-hidden="true" className="day-part" data-state={part.state} data-empty={part.kcal < 1 || undefined} style={{ flexGrow: Math.max(part.kcal, 0.001) }}>
          {!small && <span className="day-name">{part.slot.name}</span>}
        </span>
      ))}
      {spare > 0 && <span aria-hidden="true" className="day-part" data-state="later" style={{ flexGrow: spare }} />}
    </span>
  );
}
