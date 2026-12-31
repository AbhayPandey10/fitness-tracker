"use client";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { clearShopping, tickShopping } from "./actions";
import { gramsText, piecesText, plainName } from "./format";
import { LOST, Problem } from "./use-save";
import type { ShoppingLine } from "./view";

/** Small amounts of things most kitchens have: spices, salt, oil and the like. They are measured in spoons and pinches. */
const isStaple = ({ grams, unitName, name }: ShoppingLine) => grams < 10 && (/^(teaspoon|pinch|pod|leaf)$/.test(unitName ?? "") || /^(Cloves|Chilli flakes|Dried red chilli)$/.test(name));

type Change = { kind: "tick"; foodId: string; bought: boolean } | { kind: "clear"; what: "all" | "bought" };

/** Ticks show at once and are saved behind. Bought things sink to the bottom. */
export function ShoppingList({ lines }: { lines: ShoppingLine[] }) {
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [shown, change] = useOptimistic(lines, (now, act: Change) => (act.kind === "tick" ? now.map((line) => (line.foodId === act.foodId ? { ...line, bought: act.bought } : line)) : act.what === "all" ? [] : now.filter((line) => !line.bought)));
  const run = (act: Change) => start(async () => {
    change(act);
    setError(null);
    const reply = await (act.kind === "tick" ? tickShopping(act.foodId, act.bought) : clearShopping(act.what)).catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) setError(reply.message);
  });
  const page = useRef<HTMLDivElement>(null);
  // A ticked line moves to another list, which would drop the focus. It goes to the line that was next instead.
  const next = useRef<string | null>(null);
  useEffect(() => {
    if (next.current === null) return;
    const target = next.current;
    next.current = null;
    page.current?.querySelector<HTMLElement>(target ? `[data-food="${target}"]` : "h2, [data-food]")?.focus({ preventScroll: true });
  });
  const tick = (line: ShoppingLine, part: ShoppingLine[]) => {
    const index = part.findIndex((item) => item.foodId === line.foodId);
    next.current = (part[index + 1] ?? part[index - 1])?.foodId ?? "";
    run({ kind: "tick", foodId: line.foodId, bought: !line.bought });
  };
  if (!shown.length) return <section className="card p-6"><h2 className="text-title">Nothing to buy</h2><p className="mt-2 text-mute">Open a meal&apos;s recipe and add its ingredients. They collect here, with the amounts added up.</p></section>;
  const bought = shown.filter((line) => line.bought);
  const list = (part: ShoppingLine[]) => (
    <ul>
      {part.map((line) => {
        const pieces = piecesText(line.grams, line.unitName, line.unitGrams);
        return (
          <li key={line.foodId} className="border-b border-hair last:border-0">
            <label className="flex min-h-14 cursor-pointer items-center gap-3.5 py-2.5">
              <span className="relative grid size-7 shrink-0 place-items-center">
                <input type="checkbox" checked={line.bought} data-food={line.foodId} onChange={() => tick(line, part)} className="peer absolute inset-0 cursor-pointer appearance-none rounded-full border border-(--field-edge) checked:border-0 checked:bg-action" />
                <Icon name="check" className="pointer-events-none relative size-4 text-on-action opacity-0 peer-checked:opacity-100" />
              </span>
              <span className={`grow leading-snug ${line.bought ? "text-mute line-through" : "font-medium"}`}>{plainName(line.name)}{pieces && <span className="block text-note font-normal text-mute">{pieces}</span>}{line.conflict && <span className="mt-0.5 inline-block text-note font-medium text-ink">{line.conflict}</span>}</span>
              <span className="shrink-0 text-right tabular-nums"><span className={line.bought ? "text-mute" : "font-semibold"}>{gramsText(line.grams)}</span></span>
            </label>
          </li>
        );
      })}
    </ul>
  );
  const buy = shown.filter((line) => !line.bought && !isStaple(line));
  const staples = shown.filter((line) => !line.bought && isStaple(line));
  return (
    <div ref={page} className="grid gap-4">
      {buy.length > 0 && <section aria-label="To buy" className="card px-[min(1.375rem,7vw)] py-1.5">{list(buy)}</section>}
      {staples.length > 0 && <section className="card px-[min(1.375rem,7vw)] pb-1.5 pt-5"><h2 tabIndex={-1} className="text-title outline-none">Check you have</h2>{list(staples)}</section>}
      {bought.length > 0 && <section className="card px-[min(1.375rem,7vw)] pb-1.5 pt-5"><h2 tabIndex={-1} className="text-title outline-none">Bought</h2>{list(bought)}</section>}
      <Problem>{error}</Problem>
      <div className="grid gap-2.5">
        {bought.length > 0 && <button type="button" onClick={() => run({ kind: "clear", what: "bought" })} className="pill-quiet press bg-card shadow-float">Remove what I bought</button>}
        <button type="button" onClick={() => { if (sure) run({ kind: "clear", what: "all" }); setSure(!sure); }} onBlur={() => setSure(false)} className={`press min-h-12 font-semibold ${sure ? "text-danger" : "text-mute"}`}>{sure ? "Tap again to clear everything" : "Clear the list"}</button>
      </div>
      <p className="px-1.5 text-note text-mute">Weights are as in the recipes, before cooking.</p>
    </div>
  );
}
