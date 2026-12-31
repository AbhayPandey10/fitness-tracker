"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { logMeal, markMeal, moreOptions, skipMeal } from "./actions";
import { calm } from "./format";
import { OptionRow } from "./option-row";
import { LOST, Problem, useSave } from "./use-save";
import type { DaySlot, MealOption } from "./view";

type Props = {
  day: string; slot: DaySlot["slot"]; first: MealOption[];
  /** The person asked for this meal, so it takes the focus and comes into view. */
  asked: boolean;
  /** False for a moment after a save, when a second tap of a double tap would land here by accident. */
  ready: () => boolean;
  onChoose: (kcal: number | null) => void; onLogged: (id: string | undefined, name: string, skipped?: boolean) => void; onFood: () => void; onOut: () => void;
};

/** The open meal time: its suggestions, and the other ways to fill it. */
export function MealTime({ day, slot, first, asked, ready, onChoose, onLogged, onFood, onOut }: Props) {
  const [list, setList] = useState({ page: 0, options: first });
  const [chosen, setChosen] = useState(first[0]?.meal.id);
  const [scales, setScales] = useState<Record<string, number>>({});
  const [hidden, setHidden] = useState<MealOption | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const { busy, error, save, clear } = useSave();
  const skip = useSave();
  const card = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const land = () => {
    card.current?.scrollIntoView({ block: "start", behavior: calm() ? "auto" : "smooth" });
    heading.current?.focus({ preventScroll: true });
  };
  useEffect(() => { if (asked) land(); }, [asked]);

  // The row above closes as another opens. Without this, the tapped row would jump away from the thumb.
  const held = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!held.current) return;
    const { row, top } = held.current;
    held.current = null;
    // Opening swaps the button for another one, so the row itself is measured.
    window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: "instant" });
    row.querySelector<HTMLElement>("[aria-expanded]")?.focus({ preventScroll: true });
  }, [chosen]);

  const scaleOf = (option: MealOption) => scales[option.meal.id] ?? option.scale;
  const kcalOf = (option: MealOption, scale = scaleOf(option)) => (option.nutrients.kcal * scale) / option.scale;
  const quiet = () => { clear(); skip.clear(); setNote(""); };
  const show = (options: MealOption[], page: number) => {
    setList({ page, options });
    setChosen(options[0]?.meal.id);
    onChoose(options[0] ? kcalOf(options[0]) : null);
  };
  const patch = (id: string, mark: MealOption["mark"]) => setList((now) => ({ ...now, options: now.options.map((item) => (item.meal.id === id ? { ...item, mark } : item)) }));
  const load = async (page: number) => {
    setLoading(true);
    quiet();
    const reply = await moreOptions(day, slot.id, page).catch(() => null);
    setLoading(false);
    if (!reply?.ok) return setNote(reply ? reply.message : "Couldn't load more. Check your connection, then try again.");
    setHidden(null);
    show(reply.options, page);
    land();
  };
  const favourite = async (option: MealOption) => {
    const next = option.mark === "favourite" ? null : "favourite";
    patch(option.meal.id, next);
    quiet();
    const reply = await markMeal(option.meal.id, next ?? "none").catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) { patch(option.meal.id, option.mark); setNote(reply.message); }
  };
  const hide = (option: MealOption) => save(() => markMeal(option.meal.id, "hidden"), () => { setHidden(option); show(list.options.filter((item) => item.meal.id !== option.meal.id), list.page); land(); });
  const unhide = () => hidden && save(() => markMeal(hidden.meal.id, hidden.mark ?? "none"), () => { show([hidden, ...list.options], list.page); setHidden(null); land(); });
  // The first option names the meal time itself. With another one open, the card needs its heading.
  const named = !!chosen && list.options[0]?.meal.id === chosen;

  return (
    <section ref={card} className="card relative scroll-mt-3 px-[min(1.375rem,7vw)] pb-[1.375rem] pt-5 snug:pt-4 short:pt-2.5">
      <h2 ref={heading} tabIndex={-1} data-next className={named ? "sr-only" : "text-title outline-none"}>{slot.name}</h2>
      {hidden && <p role="status" className="mb-3 flex flex-wrap items-center justify-between gap-x-3 text-note text-mute"><span className="grow basis-32">{hidden.meal.name} won&apos;t be suggested again.</span><button type="button" onClick={unhide} disabled={busy} className="press min-h-11 min-w-11 font-semibold text-ink">Undo</button></p>}
      {list.options.length ? (
        <ul className="border-b border-hair">
          {list.options.map((option, index) => {
            const { id } = option.meal;
            const scale = scaleOf(option);
            return (
              <OptionRow key={id} option={option} open={id === chosen} named={index === 0} scale={scale} slotName={slot.name} busy={busy || skip.busy} error={error} recipe={`/diet/meal/${id}?slot=${slot.id}&day=${day}&portion=${scale}`}
                onOpen={(from) => { if (!ready()) return; const row = from.closest("li")!; held.current = { row, top: row.getBoundingClientRect().top }; quiet(); setChosen(id); onChoose(kcalOf(option)); }}
                onScale={(next) => { clear(); setScales({ ...scales, [id]: next }); onChoose(kcalOf(option, next)); }}
                onLog={() => { if (!ready()) return; skip.clear(); save(() => logMeal(slot.id, id, scale, day), (log) => onLogged(log, option.meal.name)); }}
                onFavourite={() => void favourite(option)} onHide={() => { if (ready()) hide(option); }} />
            );
          })}
        </ul>
      ) : list.page || hidden ? <p className="mt-3 text-mute">That is everything that fits for now. Start again from the best matches, or log a food yourself.</p> : (
        <div className="mt-3">
          <p>Nothing fits your food rules here.</p>
          <p className="mt-2 text-mute">Your diet and allergies always come first. Removing a food you dislike would open up more meals.</p>
          <Link href="/onboarding/food" className="pill-quiet press mt-4 w-full">Change my food answers</Link>
        </div>
      )}
      <Problem>{note || (list.options.length ? null : error)}</Problem>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-2.5">
        {(list.options.length > 0 || list.page > 0 || hidden) && <button type="button" onClick={() => void load(list.options.length ? list.page + 1 : 0)} disabled={loading} aria-busy={loading} className="pill-quiet press col-span-full aria-busy:opacity-60">{list.options.length ? "Show other options" : "Back to the best matches"}</button>}
        <button type="button" onClick={onFood} className="pill-quiet press col-span-full">Log another food</button>
        <button type="button" onClick={onOut} className="pill-quiet press px-2 max-[379px]:text-note">I ate out</button>
        <button type="button" onClick={() => { if (!ready()) return; clear(); skip.save(() => skipMeal(slot.id, day), (log) => onLogged(log, slot.name, true)); }} disabled={busy || skip.busy} aria-busy={skip.busy} className="pill-quiet press px-2 aria-busy:opacity-60 max-[379px]:text-note">I skipped this</button>
      </div>
      <Problem>{skip.error}</Problem>
    </section>
  );
}
