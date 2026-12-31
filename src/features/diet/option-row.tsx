"use client";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Facts } from "./facts";
import { portions, portionText, scaled, whole } from "./format";
import { Portion } from "./portion-picker";
import { Problem } from "./use-save";
import type { MealOption } from "./view";

type Props = {
  option: MealOption; open: boolean; scale: number; slotName: string; recipe: string; busy: boolean; error: string | null;
  onOpen: (from: HTMLElement) => void; onScale: (scale: number) => void; onLog: () => void; onFavourite: () => void; onHide: () => void;
};

/** One suggestion. Closed, it is a line to compare. Open, it has the portion and the one button that logs it. */
export function OptionRow({ option, open, scale, slotName, recipe, busy, error, onOpen, onScale, onLog, onFavourite, onHide }: Props) {
  const { meal, reason, mark } = option;
  const amount = scaled(option.nutrients, scale / option.scale);
  const favourite = mark === "favourite";
  return (
    <li className="group border-b border-hair last:border-0">
      <div className="flex items-start gap-2">
        <button type="button" aria-expanded={open} onClick={(event) => { if (!open) onOpen(event.currentTarget); }} className={`grow text-left ${open ? "cursor-default pt-5 group-first:pt-3" : "press flex items-start gap-4 py-4"}`}>
          <span className="block grow">
            <span className={`block font-semibold ${open ? "text-balance text-[1.625rem] leading-[1.06] tracking-[-0.045em]" : "leading-snug tracking-[-0.02em]"}`}>{favourite && !open && <><Icon name="starred" className="-mt-0.5 mr-1.5 inline size-3.5" /><span className="sr-only">Favourite. </span></>}{meal.name}</span>
            {!open && <span className="mt-0.5 block text-note text-mute">{portionText(meal.portion, option.scale) ?? portions(option.scale)}, {meal.minutes}&nbsp;min</span>}
            {!open && meal.ahead && <span className="mt-0.5 block text-note font-medium">Start the day before</span>}
            <span className={`block text-pretty text-note text-mute ${open ? "mt-1.5" : "mt-0.5"}`}>{reason}</span>
          </span>
          {!open && (
            <span className="shrink-0 text-right tabular-nums">
              <span className="block leading-snug"><span className="text-title font-semibold tracking-[-0.03em]">{whole(option.nutrients.kcal)}</span> <span className="text-note text-mute">kcal</span></span>
              <span className="block text-note text-mute">{whole(option.nutrients.protein)} g protein</span>
            </span>
          )}
        </button>
        {open && <button type="button" onClick={onFavourite} aria-pressed={favourite} aria-label="Favourite" className="press -mr-2 mt-3 group-first:mt-1 grid size-11 shrink-0 place-items-center rounded-full"><Icon name={favourite ? "starred" : "star"} /></button>}
      </div>
      {open && (
        <div className="pb-3 pt-4">
          <Facts kcal={amount.kcal} protein={amount.protein} minutes={meal.minutes} />
          {meal.ahead && <p className="mt-2.5 text-note font-medium">Start the day before</p>}
          <div className="mt-4"><Portion least={meal.least} most={meal.most} step={meal.step} text={meal.portion} value={scale} onChange={onScale} disabled={busy} /></div>
          <button type="button" onClick={onLog} disabled={busy} aria-busy={busy} className="pill press mt-3 aria-busy:opacity-60">Log {slotName.toLowerCase()}</button>
          <Problem>{error}</Problem>
          <div className="mt-1.5 flex justify-between gap-3 text-note font-medium">
            <Link href={recipe as "/diet"} className="press flex min-h-11 min-w-11 items-center">Recipe</Link>
            <button type="button" onClick={onHide} disabled={busy} className="press min-h-11 text-mute">Don&apos;t suggest again</button>
          </div>
        </div>
      )}
    </li>
  );
}
