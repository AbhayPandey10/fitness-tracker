import { whole } from "./format";
import type { DaySlot } from "./view";

export type Chosen = { slot: string; kcal: number } | null | undefined;

export const isSkipped = ({ logs }: DaySlot) => logs.length > 0 && logs.every((log) => log.status === "skipped");
export const eatenAt = ({ logs }: DaySlot) => logs.reduce((sum, log) => sum + log.nutrients.kcal, 0);

/** The day as one bar, cut into its meals and scaled to their sum. Eaten meals are filled, and the one being chosen shows how much it would take. */
export function DayBar({ slots, target, chosen, small = false }: { slots: DaySlot[]; target: number; chosen?: Chosen; small?: boolean }) {
  const parts = slots.map((item) => {
    const state = isSkipped(item) ? ("skipped" as const) : item.logs.length ? ("eaten" as const) : item.slot.id === chosen?.slot ? ("chosen" as const) : ("later" as const);
    return { ...item.slot, state, kcal: state === "eaten" ? eatenAt(item) : state === "chosen" ? chosen!.kcal : state === "later" ? item.aim : 0 };
  });
  // With every meal logged, this is what was not eaten.
  const spare = parts.some(({ state }) => state === "later" || state === "chosen") ? 0 : target - parts.reduce((sum, part) => sum + part.kcal, 0);
  return (
    <span className="day-bar" data-small={small || undefined}>
      <span className="sr-only">{parts.map(({ name, state, kcal }) => `${name}: ${state === "skipped" ? "skipped" : state === "eaten" ? `${whole(kcal)} kcal logged` : `about ${whole(Math.round(kcal / 10) * 10)} kcal`}`).join(", ")}</span>
      {parts.map(({ id, name, state, kcal }) => (
        <span key={id} aria-hidden="true" className="day-part" data-state={state} style={{ flexGrow: Math.max(kcal, 0.001) }}>
          {/* The whole name where it fits, otherwise its first letter. */}
          {!small && <span className="day-name" data-length={name.length < 6 ? "short" : name.length < 10 ? "middle" : "long"}><span>{name}</span><span>{name[0]}</span></span>}
        </span>
      ))}
      {spare > 0 && <span aria-hidden="true" className="day-part" data-state="spare" style={{ flexGrow: spare }} />}
    </span>
  );
}
