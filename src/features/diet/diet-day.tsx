"use client";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { still } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import type { Units } from "@/lib/units";
import { isSkipped } from "./day-bar";
import { DaySummary } from "./day-summary";
import { moreOptions, removeLog, restoreLog } from "./actions";
import { FoodSheet, type FoodCache } from "./food-sheet";
import { mealAhead, whole } from "./format";
import { LoggedSheet } from "./logged-sheet";
import { MealChips, MealRow } from "./meal-row";
import { MealTime } from "./meal-time";
import { useMorph } from "./morph";
import { OutSheet } from "./out-sheet";
import { ReviewCard } from "./review-card";
import { Problem, useSave } from "./use-save";
import { WaterCard } from "./water-card";
import { WeightRow } from "./weight-row";
import type { DaySlot, DietDay, MealOption, RemovedLog } from "./view";

type Props = { day: string; today: string; data: DietDay; options: MealOption[]; units: Units; /** Just logged on the recipe page. */ added?: string };

/** A second tap this soon after a save belongs to the first one. */
const DOUBLE_TAP_MS = 700;
const quietFrom = () => performance.now() + DOUBLE_TAP_MS;
const LOST_OPENING = "Couldn't open this. Check your connection, then try again.";
const holds = (data: DietDay, id: string) => data.slots.some(({ logs }) => logs.some((log) => log.id === id));

export function DietDayView({ day, today, data, options, units, added }: Props) {
  // A meal time the person opened themselves. Otherwise the next one is open.
  const [opened, setOpened] = useState<{ slot: string; options: MealOption[]; asked: boolean } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ slot: string; kcal: number | null } | null>(null);
  const [last, setLast] = useState(() => {
    const item = data.slots.find(({ logs }) => logs.some((log) => log.id === added));
    return item && added ? { slot: item.slot.id, id: added } : null;
  });
  const [removed, setRemoved] = useState<{ slot: string; log: RemovedLog } | null>(null);
  const [sheet, setSheet] = useState<{ kind: "food" | "out" | "logged"; slot: string } | null>(null);
  const [said, setSaid] = useState(last ? "Saved." : "");
  const undo = useSave();
  const page = useRef<HTMLDivElement>(null);
  const meals = useRef<HTMLOListElement>(null);
  const morphPage = useMorph(page, data);
  const morphMeals = useMorph(meals, data);
  const [foods] = useState<FoodCache>(() => new Map());

  const isToday = day === today;
  const current = opened?.slot ?? mealAhead(data);
  const shown = opened?.options ?? options;
  const kcal = picked && picked.slot === current ? picked.kcal : (shown[0]?.nutrients.kcal ?? null);
  const chosen = current && kcal ? { slot: current, kcal } : null;
  const entry = sheet && data.slots.find(({ slot }) => slot.id === sheet.slot);
  const nameOf = (id: string) => data.slots.find(({ slot }) => slot.id === id)?.slot.name ?? "Meal";

  /** Changes with the logs, so new suggestions start fresh, but not when a meal is only marked. */
  const eatenSoFar = data.slots.flatMap(({ logs }) => logs.map((log) => `${log.id}:${log.amount}:${log.nutrients.kcal}`)).join(" ");

  // The next meal's button can appear right under the thumb that just saved this one.
  const quietUntil = useRef(0);
  const before = useRef<string | null>(added ? "" : eatenSoFar);
  useLayoutEffect(() => {
    if (before.current !== eatenSoFar) quietUntil.current = quietFrom();
    before.current = eatenSoFar;
  }, [eatenSoFar]);
  const ready = () => performance.now() > quietUntil.current;

  /** Where the focus goes once the new day has arrived: the line that just changed, or the next meal. */
  const move = useRef<{ to: "line" | "next"; when: (data: DietDay) => boolean } | null>(added ? { to: "line", when: () => true } : null);
  useEffect(() => {
    const wish = move.current;
    if (!wish?.when(data)) return;
    move.current = null;
    page.current?.querySelector<HTMLElement>(`[data-${wish.to}]`)?.focus({ preventScroll: true });
    // The numbers move, the meal is ticked and the next one is ready, all at the top.
    window.scrollTo({ top: 0, behavior: still() ? "auto" : "smooth" });
  });

  /** After any change to the day, the next meal is open again with its new suggestions. */
  const settle = () => {
    quietUntil.current = quietFrom();
    setOpened(null);
    setPicked(null);
    setFailed(null);
    setRemoved(null);
    setSheet(null);
    undo.clear();
  };
  const logged = (slot: string, id: string | undefined, name: string, skipped = false) => {
    if (id) morphMeals(null, (now) => holds(now, id));
    settle();
    if (!id) return;
    setLast({ slot, id });
    setSaid(skipped ? `${nameOf(slot)} skipped.` : `${name} saved.`);
    move.current = { to: "line", when: (now) => holds(now, id) };
  };
  const undoLast = (id: string, slot: string) => undo.save(() => removeLog(id), () => {
    morphMeals(null, (now) => !holds(now, id));
    settle();
    setLast(null);
    setSaid(`${nameOf(slot)} undone.`);
    move.current = { to: "next", when: (now) => !holds(now, id) };
  });
  const taken = (slot: string, id: string, log: RemovedLog) => {
    morphMeals(null, (now) => !holds(now, id));
    settle();
    if (last?.id === id) setLast(null);
    setRemoved({ slot, log });
    setSaid(`${log.status === "skipped" ? `${nameOf(slot)} is no longer skipped` : `${log.name} removed`}. You can undo this.`);
    move.current = { to: "line", when: (now) => !holds(now, id) };
  };
  const putBack = ({ slot, log }: NonNullable<typeof removed>) => undo.save(() => restoreLog(day, slot, log), (id) => {
    logged(slot, id, log.name, log.status === "skipped");
    setSaid(`${log.status === "skipped" ? nameOf(slot) : log.name} is back.`);
  });

  /** A sheet reports closing a moment later, when another may already have taken its place. */
  const close = (kind: "food" | "out" | "logged") => setSheet((now) => (now?.kind === kind ? null : now));

  const open = async (slot: string, from: HTMLElement) => {
    setFailed(null);
    if (slot === data.nextSlotId) {
      morphMeals(from);
      setPicked(null);
      return setOpened({ slot, options, asked: true });
    }
    setOpening(slot);
    const reply = await moreOptions(day, slot, 0).catch(() => null);
    setOpening(null);
    setPicked(null);
    if (reply?.ok) {
      morphMeals(from);
      setOpened({ slot, options: reply.options, asked: true });
    }
    else setFailed(slot);
  };
  const tap = ({ slot, logs }: DaySlot, from: HTMLElement) => (logs.length ? setSheet({ kind: "logged", slot: slot.id }) : void open(slot.id, from));

  const recent = removed?.slot ?? (last && holds(data, last.id) ? last.slot : null);
  const at = current ? data.slots.findIndex(({ slot }) => slot.id === current) : data.slots.length;
  const missed = data.slots.slice(0, at).filter(({ logs }) => !logs.length);
  // While a meal is open, everything before it is small. At the end of the day there is room for whole lines.
  const chips = data.slots.slice(0, at).filter(({ slot, logs }) => slot.id !== recent && (current !== null || !logs.length));
  const undoing = removed ? { run: () => putBack(removed), busy: undo.busy } : last ? { run: () => undoLast(last.id, last.slot), busy: undo.busy } : undefined;
  const gone = removed && (removed.log.status === "skipped" ? "Skip" : removed.log.name);
  const adding = data.slots.findLast(({ logs }) => logs.length)?.slot;

  return (
    <div ref={page} className="[overflow-anchor:none] grid gap-4 snug:gap-3 short:gap-2">
      <div data-part="summary" data-look="summary" className="relative"><DaySummary data={data} today={isToday} chosen={chosen} /></div>
      {isToday && data.review && <div data-part="review" data-look="review" className="relative"><ReviewCard review={data.review} now={data.targets} onAnswer={(words) => { morphPage(null, (now) => !now.review); setSaid(words); move.current = { to: "next", when: (now) => !now.review }; }} /></div>}
      <ol ref={meals} className="grid gap-1" aria-label="Meals">
        {chips.length > 0 && (
          // On a short screen the line just changed matters more, and these move below, so the next button stays in view.
          <li data-part="chips" data-look={chips.map(({ slot, logs }) => `${slot.id}${logs.length}`).join(" ")} className={`relative ${recent ? "short:order-last" : ""}`}>
            <MealChips items={chips} opening={opening} onTap={tap} />
            {chips.some(({ slot }) => slot.id === failed) && <Problem>{LOST_OPENING}</Problem>}
          </li>
        )}
        {data.slots.map((item) => {
          const { slot, logs } = item;
          if (chips.includes(item)) return null;
          if (slot.id === current) {
            return (
              <li key={slot.id} data-part={slot.id} data-look={`open ${eatenSoFar}`} className="relative py-1 first:pt-0 snug:pt-0">
                {removed?.slot === slot.id && gone && (
                  <div data-line="" tabIndex={-1} className="mb-2 px-1.5 outline-none">
                    <div className="flex flex-wrap items-center justify-between gap-x-3"><p className="grow basis-40 text-note text-mute">{gone} removed.</p><button type="button" disabled={undo.busy} aria-busy={undo.busy} onClick={() => putBack(removed)} className="pill-quiet press min-h-11 bg-card px-4 text-note shadow-float aria-busy:opacity-60">Undo</button></div>
                    <Problem>{undo.error}</Problem>
                  </div>
                )}
                <MealTime key={`${slot.id} ${eatenSoFar}`} day={day} slot={slot} first={shown} asked={!!opened?.asked} ready={ready} onChoose={(value) => setPicked({ slot: slot.id, kcal: value })} onLogged={(id, name, skipped) => logged(slot.id, id, name, skipped)} onFood={() => setSheet({ kind: "food", slot: slot.id })} onOut={() => setSheet({ kind: "out", slot: slot.id })} />
              </li>
            );
          }
          const changed = slot.id === recent;
          return (
            <li key={slot.id} data-part={slot.id} data-look={`line ${logs.map(({ id, amount: size }) => `${id}${size}`).join(" ")} ${changed}`} className="relative">
              <MealRow item={item} opening={opening === slot.id} removed={changed && gone ? gone : undefined} undo={changed ? undoing : undefined} problem={failed === slot.id ? LOST_OPENING : changed ? undo.error : null} onTap={(from) => tap(item, from)} />
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">{said && `${said} ${whole(Math.abs(data.left.kcal))} kcal ${data.left.kcal >= 0 ? "left" : "over"}.`}</p>
      {!current && adding && (
        <section className="card p-[min(1.375rem,7vw)]">
          <h2 data-next tabIndex={-1} className="text-title outline-none">{missed.length ? "That was the last meal" : data.slots.some(isSkipped) ? "That was the day" : "Every meal is logged"}</h2>
          <p className="mt-2 text-mute">{missed.length ? "If you ate at another time too, add it above." : !isToday ? "Tap a meal to correct it." : data.left.kcal > data.targets.kcal * 0.15 ? "There is still room today. If you're hungry, have something more and add it here." : "Nothing more to do today. If you eat something else, add it here."}</p>
          <button type="button" onClick={() => setSheet({ kind: "food", slot: adding.id })} className="pill-quiet press mt-4 w-full">Add to {adding.name.toLowerCase()}</button>
        </section>
      )}
      <WaterCard day={day} ml={data.waterMl} target={data.targets.waterMl} />
      <section aria-label="More" className="card divide-y divide-hair px-[min(1.375rem,7vw)] py-1.5">
        {isToday && <WeightRow today={today} weight={data.weight} units={units} />}
        <Row href="/diet/shopping" title="Shopping list" note="Ingredients you want to buy" />
        <Row href="/diet/targets" title="Your targets" note="How the numbers are worked out" />
      </section>

      <Sheet open={sheet?.kind === "food"} onClose={() => close("food")} title={entry ? `Add to ${entry.slot.name.toLowerCase()}` : ""}>{entry && <FoodSheet cache={foods} day={day} slot={entry.slot} onLogged={(id, name) => logged(entry.slot.id, id, name)} />}</Sheet>
      {/* A restaurant doesn't cook less because of a large breakfast, so this starts from the meal's normal share. */}
      <Sheet open={sheet?.kind === "out"} onClose={() => close("out")} title="I ate out">{entry && <OutSheet day={day} slot={entry.slot} planned={data.targets.kcal * entry.slot.share} onLogged={(id, name) => logged(entry.slot.id, id, name)} />}</Sheet>
      <Sheet open={sheet?.kind === "logged"} onClose={() => close("logged")} title={entry?.slot.name ?? ""}>{entry && <LoggedSheet day={day} entry={entry} onChanged={(name) => { settle(); setSaid(`${name} changed.`); }} onRemoved={(id, log) => taken(entry.slot.id, id, log)} onFood={() => setSheet({ kind: "food", slot: entry.slot.id })} />}</Sheet>
    </div>
  );
}

const Row = ({ href, title, note }: { href: "/diet/shopping" | "/diet/targets"; title: string; note: string }) => (
  <Link href={href} className="press flex min-h-16 items-center gap-4 py-2.5"><span className="grow"><span className="block font-semibold">{title}</span><span className="block text-note text-mute">{note}</span></span><Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" /></Link>
);
