"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/components/icons";
import { Facts } from "./facts";
import { addToShopping, logMeal, markMeal } from "./actions";
import { gramsText, piecesText, plainName, scaled, whole } from "./format";
import { Portion } from "./portion-picker";
import type { Allergen, Nutrients } from "./types";
import { Problem, useSave } from "./use-save";
import type { MealView } from "./view";

type Props = { view: MealView; allergies: Allergen[]; one: Nutrients; start: number; log: { slot: string; name: string; day: string } | null };

/** The recipe, with every amount following the chosen portion. */
export function MealDetail({ view: { meal, mark, refused }, allergies, one, start, log }: Props) {
  const router = useRouter();
  const [scale, setScale] = useState(start);
  const [listed, setListed] = useState<number | null>(null);
  const [favourite, setFavourite] = useState(mark === "favourite");
  const logging = useSave();
  const other = useSave();
  const all = scaled(one, scale);
  const toggle = () => { const next = !favourite; setFavourite(next); other.save(() => markMeal(meal.id, next ? "favourite" : "none").then((reply) => { if (!reply.ok) setFavourite(!next); return reply; }, (lost) => { setFavourite(!next); throw lost; })); };
  return (
    <div className="grid gap-4">
      <section className="card p-[min(1.375rem,7vw)]">
        <Facts kcal={all.kcal} protein={all.protein} minutes={meal.minutes} />
        {meal.ahead && <p className="mt-2.5 text-note font-medium">Start the day before</p>}
        <div className="mt-4"><Portion least={meal.least} most={meal.most} step={meal.step} text={meal.portion} value={scale} onChange={(next) => { logging.clear(); other.clear(); setScale(next); }} disabled={logging.busy} /></div>
        {refused ? <p className="mt-4 border-l-2 border-ink pl-4">{refused.replace(/\.$/, "")}. It won&apos;t be suggested to you.</p> : log && (
          <button type="button" disabled={logging.busy} aria-busy={logging.busy} className="pill press mt-3 aria-busy:opacity-60"
            onClick={() => logging.save(() => logMeal(log.slot, meal.id, scale, log.day), (id) => router.replace(`/diet?day=${log.day}${id ? `&added=${id}` : ""}`))}>Log {log.name.toLowerCase()}</button>
        )}
        <Problem>{logging.error}</Problem>
      </section>

      <section className="card p-[min(1.375rem,7vw)]">
        <h2 className="text-title">Ingredients</h2>
        <ul className="mt-2">
          {meal.items.map(({ food, grams }) => {
            const pieces = piecesText(grams * scale, food.unitName, food.unitGrams);
            return <li key={food.id} className="flex items-baseline justify-between gap-4 border-b border-hair py-3 last:border-0"><span>{plainName(food.name)}{pieces && <span className="block text-note text-mute">{pieces}</span>}</span><span className="shrink-0 font-semibold tabular-nums">{gramsText(grams * scale)}</span></li>;
          })}
        </ul>
        {allergies.length > 0 && <p className="mt-2 text-note text-mute">{allergies.includes("gluten") && "Buy rice, bajra, maize and buckwheat flour marked gluten-free. "}Always check the label: recipes vary by brand.</p>}
        {!refused && <button type="button" disabled={other.busy} onClick={() => other.save(() => addToShopping(meal.id, scale), () => setListed(scale))} className="pill-quiet press mt-3 w-full">Add to shopping list</button>}
        <p role="status" className="text-note text-mute not-empty:mt-3">{listed !== null && <>Added. <Link href="/diet/shopping" className="inline-flex min-h-11 items-center font-semibold text-ink underline underline-offset-4">See the list</Link></>}</p>
        <Problem>{other.error}</Problem>
      </section>

      <section className="card p-[min(1.375rem,7vw)]">
        <h2 className="text-title">Steps</h2>
        <ol className="mt-3 grid gap-4">
          {meal.steps.map((step, index) => <li key={index} className="grid grid-cols-[1.5rem_1fr] gap-2"><span aria-hidden="true" className="font-semibold tabular-nums text-mute">{index + 1}</span><span>{step}</span></li>)}
        </ol>
      </section>

      <section className="px-1.5 pt-3">
        <h2 className="text-title">In this portion</h2>
        <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-2.5">
          {([["Energy", all.kcal, "kcal"], ["Protein", all.protein, "g"], ["Carbs", all.carbs, "g"], ["Fat", all.fat, "g"], ["Fibre", all.fibre, "g"]] as const).map(([label, value, unit]) => <div key={label} className="contents"><dt className="text-mute">{label}</dt><dd className="text-right font-medium tabular-nums">{whole(value)} {unit}</dd></div>)}
        </dl>
        <p className="mt-4 text-note text-mute">Estimates, worked out from the ingredients as weighed before cooking. Brands and cooking change them a little.</p>
        <button type="button" onClick={toggle} aria-pressed={favourite} className="pill-quiet press mt-5 gap-2 bg-card shadow-float"><Icon name={favourite ? "starred" : "star"} className="size-5" />Favourite</button>
      </section>
    </div>
  );
}
