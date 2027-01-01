"use client";
import { useEffect, useEffectEvent, useOptimistic, useRef, useState, useTransition } from "react";
import { still } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { clearShopping, tickShopping } from "./actions";
import { gramsText, piecesText, plainName } from "./format";
import { useMorph } from "./morph";
import { LOST, Problem } from "./use-save";
import type { ShoppingLine } from "./view";

/** Small amounts of things most kitchens have: spices, salt, oil and the like. They are measured in spoons and pinches. */
const isStaple = ({ grams, unitName, name }: ShoppingLine) => grams < 10 && (/^(teaspoon|pinch|pod|leaf)$/.test(unitName ?? "") || /^(Cloves|Chilli flakes|Dried red chilli)$/.test(name));

/** How long a ticked line stays where it is: long enough to see it ticked, and to tick the next one before the list moves. */
const REST_MS = 700;

type Change = { kind: "tick"; foodId: string; bought: boolean } | { kind: "clear"; what: "all" | "bought" };

/** Ticks show at once and are saved behind. Bought things sink to the bottom once the ticking pauses. */
export function ShoppingList({ lines }: { lines: ShoppingLine[] }) {
  const [, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [sure, setSure] = useState(false);
  const [shown, change] = useOptimistic(lines, (now, act: Change) => (act.kind === "tick" ? now.map((line) => (line.foodId === act.foodId ? { ...line, bought: act.bought } : line)) : act.what === "all" ? [] : now.filter((line) => !line.bought)));
  const page = useRef<HTMLDivElement>(null);
  // Lines move on their own within a card, and a card that is new or empty moves as a whole. The order of these matters: lines first.
  const [buyRows, stapleRows, boughtRows] = [useRef<HTMLUListElement>(null), useRef<HTMLUListElement>(null), useRef<HTMLUListElement>(null)];
  const morphs = [useMorph(buyRows, null), useMorph(stapleRows, null), useMorph(boughtRows, null), useMorph(page, null)];
  const run = (act: Change) => start(async () => {
    if (act.kind === "clear") for (const morph of morphs) morph();
    change(act);
    setError(null);
    const reply = await (act.kind === "tick" ? tickShopping(act.foodId, act.bought) : clearShopping(act.what)).catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) setError(reply.message);
  });
  // A ticked line moves to another list, which would drop the focus. It goes to the line that was next instead.
  const next = useRef<string | null>(null);
  // Where each line is, which follows the ticks a moment later.
  const [placed, setPlaced] = useState(() => new Map(lines.map(({ foodId, bought }) => [foodId, bought])));
  const isPlaced = ({ foodId, bought }: ShoppingLine) => placed.get(foodId) ?? bought;
  const unsettled = shown.filter((line) => isPlaced(line) !== line.bought).map(({ foodId }) => foodId).join(" ");
  const settle = useEffectEvent(() => {
    const leaving = new Set(unsettled.split(" "));
    const from = (document.activeElement as HTMLElement | null)?.dataset.food;
    if (from && leaving.has(from)) {
      const near = [...page.current!.querySelectorAll<HTMLElement>("[data-food]")];
      const index = near.findIndex((el) => el.dataset.food === from);
      const stays = (el: HTMLElement) => !leaving.has(el.dataset.food!);
      next.current = (near.slice(index + 1).find(stays) ?? near.slice(0, index).findLast(stays))?.dataset.food ?? "";
    }
    for (const morph of morphs) morph();
    setPlaced(new Map(shown.map(({ foodId, bought }) => [foodId, bought])));
  });
  useEffect(() => {
    if (!unsettled) return;
    const timer = setTimeout(() => settle(), still() ? 0 : REST_MS);
    return () => clearTimeout(timer);
  }, [unsettled]);
  useEffect(() => {
    if (next.current === null) return;
    const target = next.current;
    next.current = null;
    page.current?.querySelector<HTMLElement>(target ? `[data-food="${target}"]` : "h2, [data-food]")?.focus({ preventScroll: true });
  });
  const tick = (line: ShoppingLine) => run({ kind: "tick", foodId: line.foodId, bought: !line.bought });
  if (!shown.length) return <section className="card p-6"><h2 className="text-title">Nothing to buy</h2><p className="mt-2 text-mute">Open a meal&apos;s recipe and add its ingredients. They collect here, with the amounts added up.</p></section>;
  // The server already sorts a ticked line away. Here it keeps its place until the list moves.
  const order = [...placed.keys()];
  const placeOf = ({ foodId }: ShoppingLine) => { const index = order.indexOf(foodId); return index < 0 ? order.length : index; };
  const sorted = shown.toSorted((a, b) => placeOf(a) - placeOf(b));
  const bought = sorted.filter(isPlaced);
  const list = (part: ShoppingLine[], rows: React.Ref<HTMLUListElement>) => (
    <ul ref={rows}>
      {part.map((line) => {
        const pieces = piecesText(line.grams, line.unitName, line.unitGrams);
        return (
          <li key={line.foodId} data-part={line.foodId} className="relative border-b border-hair last:border-0">
            <label className="flex min-h-14 cursor-pointer items-center gap-3.5 py-2.5">
              <span className="relative grid size-7 shrink-0 place-items-center">
                <input type="checkbox" checked={line.bought} data-food={line.foodId} onChange={() => tick(line)} className="peer absolute inset-0 cursor-pointer appearance-none rounded-full border border-(--field-edge) transition-colors duration-180 checked:border-action checked:bg-action" />
                <Icon name="check" className="tick pointer-events-none relative size-4 text-on-action" />
              </span>
              <span className="grow leading-snug"><span className={`strike font-medium ${line.bought ? "text-mute" : ""}`} data-on={line.bought}>{plainName(line.name)}</span>{pieces && <span className="block text-note font-normal text-mute">{pieces}</span>}{line.conflict && <span className="mt-0.5 inline-block text-note font-medium text-ink">{line.conflict}</span>}</span>
              <span className="shrink-0 text-right tabular-nums"><span className={`font-semibold transition-colors duration-320 ${line.bought ? "text-mute" : ""}`}>{gramsText(line.grams)}</span></span>
            </label>
          </li>
        );
      })}
    </ul>
  );
  const buy = sorted.filter((line) => !isPlaced(line) && !isStaple(line));
  const staples = sorted.filter((line) => !isPlaced(line) && isStaple(line));
  return (
    <div ref={page} className="[overflow-anchor:none] grid gap-4">
      {buy.length > 0 && <div data-part="buy" className="relative"><section aria-label="To buy" className="card px-[min(1.375rem,7vw)] py-1.5">{list(buy, buyRows)}</section></div>}
      {staples.length > 0 && <div data-part="staples" className="relative"><section className="card px-[min(1.375rem,7vw)] pb-1.5 pt-5"><h2 tabIndex={-1} className="text-title outline-none">Check you have</h2>{list(staples, stapleRows)}</section></div>}
      {bought.length > 0 && <div data-part="bought" className="relative"><section className="card px-[min(1.375rem,7vw)] pb-1.5 pt-5"><h2 tabIndex={-1} className="text-title outline-none">Bought</h2>{list(bought, boughtRows)}</section></div>}
      <div>
        <Problem>{error}</Problem>
        <div className="grid gap-2.5">
        {bought.length > 0 && <button type="button" onClick={() => run({ kind: "clear", what: "bought" })} className="pill-quiet press bg-card shadow-float">Remove what I bought</button>}
        <button type="button" onClick={() => { if (sure) run({ kind: "clear", what: "all" }); setSure(!sure); }} onBlur={() => setSure(false)} className={`press min-h-12 font-semibold ${sure ? "text-danger" : "text-mute"}`}>{sure ? "Tap again to clear everything" : "Clear the list"}</button>
        </div>
      </div>
      <p className="px-1.5 text-note text-mute">Weights are as in the recipes, before cooking.</p>
    </div>
  );
}
