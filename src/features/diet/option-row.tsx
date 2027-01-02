"use client";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { Facts } from "./facts";
import { portions, portionText, scaled, whole } from "./format";
import { Portion } from "./portion-picker";
import { Star } from "./star";
import { Problem } from "./use-save";
import type { MealOption } from "./view";

type Props = {
  option: MealOption; open: boolean; /** Its place in the list, for the animation. */ place: number; scale: number; slotName: string; recipe: string; busy: boolean; error: string | null;
  onOpen: (from: HTMLElement) => void; onScale: (scale: number) => void; onLog: () => void; onFavourite: () => void; onHide: (from: HTMLElement) => void;
};

/** One suggestion. Closed, it is a line to compare. Open, it says which meal it is for, and has the portion and the one button that logs it. */
export function OptionRow({ option, open, place, scale, slotName, recipe, busy, error, onOpen, onScale, onLog, onFavourite, onHide }: Props) {
  const { meal, reason, mark } = option;
  const amount = scaled(option.nutrients, scale / option.scale);
  const favourite = mark === "favourite";
  const part = { "data-part": `${place}`, "data-look": `${meal.id} ${open}` };
  if (!open) {
    return (
      <li {...part} className="relative border-b border-hair last:border-0">
        <button type="button" aria-expanded={false} onClick={(event) => onOpen(event.currentTarget)} className="press @container flex w-full flex-wrap items-start gap-x-4 gap-y-1 py-4 text-left">
          <span className="block grow basis-32">
            <span className="block font-semibold leading-snug tracking-[-0.02em]">{favourite && <><Icon name="starred" className="-mt-0.5 mr-1.5 inline size-3.5" /><span className="sr-only">Favourite. </span></>}{meal.name}</span>
            <span className="mt-0.5 block text-note text-mute">{portionText(meal.portion, option.scale) ?? portions(option.scale)}, {meal.minutes}&nbsp;min</span>
            {meal.ahead && <span className="mt-0.5 block text-note font-medium">Start the day before</span>}
            <span className="mt-0.5 block text-pretty text-note text-mute">{reason}</span>
          </span>
          <span className="shrink-0 tabular-nums @min-[15rem]:text-right">
            <span className="block leading-snug"><span className="text-title font-semibold tracking-[-0.03em]">{whole(option.nutrients.kcal)}</span> <span className="text-note text-mute">kcal</span></span>
            <span className="block text-note text-mute">{whole(option.nutrients.protein)} g protein</span>
          </span>
        </button>
      </li>
    );
  }
  return (
    <li {...part} className="group relative border-b border-hair pb-3 pt-5 first:pt-0 last:border-0">
      <div className="flex flex-wrap-reverse items-start gap-x-2">
        <button type="button" aria-expanded className="min-h-11 grow basis-32 cursor-default text-balance text-left text-[min(1.625rem,9.4vw)] font-semibold leading-[1.06] tracking-[-0.045em] snug:text-[min(1.5rem,9.4vw)] snug:leading-[1.06]">{meal.name}</button>
        <button type="button" onClick={onFavourite} aria-pressed={favourite} aria-label="Favourite" className="press -mr-2 ml-auto grid size-11 shrink-0 place-items-center rounded-full"><Star on={favourite} /></button>
      </div>
      <p className="mt-1 text-pretty text-note text-mute"><span className="font-semibold text-ink">{slotName}<span className="sr-only">.</span>&ensp;</span>{reason}</p>
      <div className="mt-3.5 short:mt-1.5"><Facts kcal={amount.kcal} protein={amount.protein} minutes={meal.minutes} /></div>
      {meal.ahead && <p className="mt-2 text-note font-medium">Start the day before</p>}
      <div className="mt-3.5 short:mt-2.5"><Portion least={meal.least} most={meal.most} step={meal.step} text={meal.portion} value={scale} onChange={onScale} disabled={busy} /></div>
      <button type="button" onClick={onLog} disabled={busy} aria-busy={busy} className="pill press mt-3 aria-busy:opacity-60 short:mt-2 short:min-h-13">Log {slotName.toLowerCase()}</button>
      <Problem>{error}</Problem>
      <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-note font-medium">
        <Link href={recipe as "/diet"} className="press flex min-h-11 min-w-11 items-center">Recipe</Link>
        <button type="button" onClick={(event) => onHide(event.currentTarget)} disabled={busy} className="press min-h-11 text-mute">Don&apos;t suggest again</button>
      </div>
    </li>
  );
}
