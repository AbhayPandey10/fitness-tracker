"use client";
import { Icon } from "@/components/icons";
import { eatenAt, isSkipped } from "./day-bar";
import { amountText, gramsText, whole } from "./format";
import { Problem } from "./use-save";
import type { DaySlot } from "./view";

const portionOf = ({ amount, portion }: DaySlot["logs"][number]) => (amount === null || (portion && amount === 1) ? "" : portion ? `${amountText(amount)} × ` : `${gramsText(amount)} `);
const textOf = ({ logs }: DaySlot) => logs.map((log) => (log.status === "skipped" ? "Skipped" : `${portionOf(log)}${log.name}`)).join(", ");

/** One meal time as a line: what was logged, or about how much is planned. With `undo`, it is the change just made. */
export function MealRow({ item, opening, problem, removed, undo, onTap }: {
  item: DaySlot; opening: boolean; problem: string | null; removed?: string; undo?: { run: () => void; busy: boolean }; onTap: (from: HTMLElement) => void;
}) {
  const { slot, logs, aim } = item;
  const skipped = isSkipped(item);
  return (
    <div data-line={undo ? "" : undefined} tabIndex={undo ? -1 : undefined} className="outline-none">
      <div className="flex flex-wrap items-center gap-x-3 px-1.5">
        <button type="button" onClick={(event) => onTap(event.currentTarget)} aria-busy={opening} className={`press flex min-h-14 grow basis-40 flex-wrap items-center gap-x-3.5 py-2 text-left aria-busy:opacity-60 ${undo ? "short:min-h-11 short:py-1" : ""}`}>
          <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${logs.length && !skipped ? "bg-action text-on-action" : "bg-card shadow-float"}`}><Icon name={skipped ? "minus" : logs.length ? "check" : "plus"} className={`size-4 ${undo && logs.length && !skipped ? "tick-draw" : ""}`} /></span>
          <span className="grow basis-24">
            <span className="block font-semibold leading-snug">{slot.name}{logs.length > 0 && !skipped && <span className="sr-only"> logged</span>}</span>
            {removed && <span className="block text-note leading-snug text-mute">{removed} removed</span>}
            {logs.length > 0 && <span className={`block text-note leading-snug text-mute ${undo && !skipped && !removed ? "short:sr-only" : ""}`}>{textOf(item)}</span>}
          </span>
          {logs.length > 0 && !skipped && <span className={`shrink-0 text-note tabular-nums text-mute ${undo ? "max-[379px]:hidden" : ""}`}><span className="text-body font-semibold text-ink">{whole(eatenAt(item))}</span> kcal</span>}
          {!logs.length && !removed && <span className="shrink-0 text-note tabular-nums text-mute">about {whole(aim)} kcal</span>}
        </button>
        {undo && <button type="button" disabled={undo.busy} aria-busy={undo.busy} onClick={undo.run} className="pill-quiet press min-h-11 shrink-0 bg-card px-4 text-note shadow-float aria-busy:opacity-60">Undo</button>}
      </div>
      <Problem>{problem}</Problem>
    </div>
  );
}

/** Meals before the open one, together on a single line that scrolls, so the next meal stays in view. */
export function MealChips({ items, opening, onTap }: { items: DaySlot[]; opening: string | null; onTap: (item: DaySlot, from: HTMLElement) => void }) {
  return (
    <ul aria-label="Earlier meals" className="chips -mx-4 flex gap-2 overflow-x-auto px-5.5 py-2 snug:py-1">
      {items.map((item) => {
        const { slot, logs } = item;
        const skipped = isSkipped(item);
        return (
          <li key={slot.id} className="shrink-0">
            <button type="button" onClick={(event) => onTap(item, event.currentTarget)} aria-busy={opening === slot.id} className="pill-quiet press min-h-11 gap-1.5 whitespace-nowrap bg-card pl-3 pr-4 text-note shadow-float aria-busy:opacity-60">
              <Icon name={skipped ? "minus" : logs.length ? "check" : "plus"} className="size-4" />
              <span className={skipped ? "text-mute" : ""}>{slot.name}</span>
              {logs.length > 0 && <span className="sr-only">{skipped ? " " : ` logged ${whole(eatenAt(item))} kcal, `}{textOf(item)}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
