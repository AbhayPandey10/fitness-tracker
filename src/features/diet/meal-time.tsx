"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { logMeal, markMeal, moreOptions, skipMeal } from "./actions";
import { useMorph } from "./morph";
import { OptionRow } from "./option-row";
import { LOST, Problem, useSave } from "./use-save";
import type { DaySlot, MealOption } from "./view";

type Props = {
  day: string; slot: DaySlot["slot"]; first: MealOption[];
  /** The person asked for this meal, so it takes the focus. */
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
  const [hidden, setHidden] = useState<{ option: MealOption; at: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [said, setSaid] = useState("");
  const { busy, error, save, clear } = useSave();
  const skip = useSave();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (asked) heading.current?.focus({ preventScroll: true }); }, [asked]);

  // Every change happens in place. The page never scrolls to it: the line that was touched stays under the thumb.
  const rows = useRef<HTMLUListElement>(null);
  const morph = useMorph(rows, null);
  const focusOn = useRef<string | null>(null);
  useEffect(() => {
    if (!focusOn.current) return;
    const target = rows.current?.querySelector<HTMLElement>(focusOn.current);
    focusOn.current = null;
    target?.focus({ preventScroll: true });
  });

  const scaleOf = (option: MealOption) => scales[option.meal.id] ?? option.scale;
  const kcalOf = (option: MealOption, scale = scaleOf(option)) => (option.nutrients.kcal * scale) / option.scale;
  const quiet = () => { clear(); skip.clear(); setNote(""); };
  const choose = (option: MealOption | undefined) => {
    setChosen(option?.meal.id);
    onChoose(option ? kcalOf(option) : null);
  };
  const open = (option: MealOption, from: HTMLElement) => {
    morph(from);
    focusOn.current = "[aria-expanded=true]";
    quiet();
    choose(option);
  };
  // The note about a hidden meal takes the place the meal had.
  const places: (MealOption | null)[] = hidden ? [...list.options.slice(0, hidden.at), null, ...list.options.slice(hidden.at)] : list.options;
  const patch = (id: string, mark: MealOption["mark"]) => setList((now) => ({ ...now, options: now.options.map((item) => (item.meal.id === id ? { ...item, mark } : item)) }));
  /** Other ideas take the place of these. */
  const load = async (page: number) => {
    if (loading) return;
    setLoading(true);
    quiet();
    const reply = await moreOptions(day, slot.id, page).catch(() => null);
    setLoading(false);
    if (!reply?.ok) return setNote(reply ? reply.message : "Couldn't load more. Check your connection, then try again.");
    morph();
    setHidden(null);
    setList({ page, options: reply.options });
    choose(reply.options[0]);
    setSaid(reply.options.length ? `${reply.options.length} other ideas. First: ${reply.options[0]!.meal.name}.` : "No other ideas.");
  };
  const favourite = async (option: MealOption) => {
    const next = option.mark === "favourite" ? null : "favourite";
    patch(option.meal.id, next);
    quiet();
    const reply = await markMeal(option.meal.id, next ?? "none").catch(() => ({ ok: false as const, message: LOST }));
    if (!reply.ok) { patch(option.meal.id, option.mark); setNote(reply.message); }
  };
  const hide = (option: MealOption, from: HTMLElement) => save(() => markMeal(option.meal.id, "hidden"), () => {
    // Counted without the note about an earlier hidden meal, which goes now.
    const at = list.options.indexOf(option);
    const options = list.options.filter((item) => item !== option);
    const place = Math.min(at, options.length);
    morph(from, undefined, `${place}`);
    focusOn.current = "[data-undo]";
    setHidden({ option, at: place });
    setList({ ...list, options });
    choose(options[place] ?? options[place - 1]);
  });
  const unhide = (from: HTMLElement) => hidden && save(() => markMeal(hidden.option.meal.id, hidden.option.mark ?? "none"), () => {
    morph(from);
    focusOn.current = "[aria-expanded=true]";
    setList({ ...list, options: list.options.toSpliced(hidden.at, 0, hidden.option) });
    setHidden(null);
    choose(hidden.option);
  });

  return (
    <section className="card relative px-[min(1.375rem,7vw)] pb-[1.375rem] pt-5 snug:pt-4 short:pt-2.5">
      <h2 ref={heading} tabIndex={-1} data-next className={list.options.length ? "sr-only" : "text-title outline-none"}>{slot.name}</h2>
      {places.length > 0 && (
        <ul ref={rows} className="border-b border-hair">
          {places.map((option, place) => option === null ? (
            <li key="hidden" data-part={`${place}`} data-look={`hidden ${hidden!.option.meal.id}`} className="relative border-b border-hair py-2.5 last:border-0">
              <div role="status" className="flex flex-wrap items-center justify-between gap-x-3 text-note text-mute"><span className="grow basis-32">{hidden!.option.meal.name} won&apos;t be suggested again.</span><button type="button" data-undo onClick={(event) => unhide(event.currentTarget)} disabled={busy} className="press min-h-11 min-w-11 font-semibold text-ink">Undo</button></div>
            </li>
          ) : (
            <OptionRow key={option.meal.id} option={option} place={place} open={option.meal.id === chosen} scale={scaleOf(option)} slotName={slot.name} busy={busy || skip.busy} error={error} recipe={`/diet/meal/${option.meal.id}?slot=${slot.id}&day=${day}&portion=${scaleOf(option)}`}
              onOpen={(from) => { if (ready()) open(option, from); }}
              onScale={(next) => { clear(); setScales({ ...scales, [option.meal.id]: next }); onChoose(kcalOf(option, next)); }}
              onLog={() => { if (!ready()) return; skip.clear(); save(() => logMeal(slot.id, option.meal.id, scaleOf(option), day), (log) => onLogged(log, option.meal.name)); }}
              onFavourite={() => void favourite(option)} onHide={(from) => { if (ready()) hide(option, from); }} />
          ))}
        </ul>
      )}
      {list.options.length ? null : list.page || hidden ? <p className="mt-3 text-mute">That is everything that fits for now. Start again from the best matches, or log a food yourself.</p> : (
        <div className="mt-3">
          <p>Nothing fits your food rules here.</p>
          <p className="mt-2 text-mute">Your diet and allergies always come first. Removing a food you dislike would open up more meals.</p>
          <Link href="/onboarding/food" className="pill-quiet press mt-4 w-full">Change my food answers</Link>
        </div>
      )}
      <Problem>{note || (list.options.length ? null : error)}</Problem>
      {(list.options.length > 0 || list.page > 0 || hidden) && (
        <button type="button" onClick={() => void load(list.options.length ? list.page + 1 : 0)} aria-busy={loading} className="press mx-auto mt-1 flex min-h-12 items-center gap-2 px-4 text-note font-semibold text-mute aria-busy:opacity-60">
          <Icon name="swap" className="size-5 shrink-0" />{list.options.length ? "Other meal ideas" : "Back to the best matches"}
        </button>
      )}
      <p role="status" className="sr-only">{said}</p>
      <div className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-2.5">
        <button type="button" onClick={onFood} className="pill-quiet press col-span-full">Show other options</button>
        <button type="button" onClick={onOut} className="pill-quiet press px-2 max-[379px]:text-note">I ate out</button>
        <button type="button" onClick={() => { if (!ready()) return; clear(); skip.save(() => skipMeal(slot.id, day), (log) => onLogged(log, slot.name, true)); }} disabled={busy || skip.busy} aria-busy={skip.busy} className="pill-quiet press px-2 aria-busy:opacity-60 max-[379px]:text-note">I skipped this</button>
      </div>
      <Problem>{skip.error}</Problem>
    </section>
  );
}
