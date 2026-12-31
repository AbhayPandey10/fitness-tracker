"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import type { Units } from "@/lib/units";
import { planDay } from "./day-bar";
import { DaySummary } from "./day-summary";
import { moreOptions, removeLog } from "./actions";
import { FoodSheet } from "./food-sheet";
import { amountText, gramsText, mealAhead, whole } from "./format";
import { LoggedSheet } from "./logged-sheet";
import { MealTime } from "./meal-time";
import { OutSheet } from "./out-sheet";
import { ReviewCard } from "./review-card";
import { Problem, useSave } from "./use-save";
import { WaterCard } from "./water-card";
import { WeightRow } from "./weight-row";
import type { DaySlot, DietDay, MealOption } from "./view";

type Props = { day: string; today: string; data: DietDay; options: MealOption[]; units: Units };

const portionOf = ({ amount, portion }: DaySlot["logs"][number]) => (amount === null || (portion && amount === 1) ? "" : portion ? `${amountText(amount)} × ` : `${gramsText(amount)} `);
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function DietDayView({ day, today, data, options, units }: Props) {
  // A meal time the person opened themselves. Otherwise the next one is open.
  const [opened, setOpened] = useState<{ slot: string; options: MealOption[] } | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [picked, setPicked] = useState<{ slot: string; kcal: number | null } | null>(null);
  const [last, setLast] = useState<{ slot: string; id: string; name: string } | null>(null);
  const [sheet, setSheet] = useState<{ kind: "food" | "out" | "logged"; slot: string } | null>(null);
  const undo = useSave();
  const line = useRef<HTMLDivElement>(null);

  const isToday = day === today;
  const current = opened?.slot ?? mealAhead(data);
  const shown = opened?.options ?? options;
  const kcal = picked && picked.slot === current ? picked.kcal : (shown[0]?.nutrients.kcal ?? null);
  const chosen = current && kcal ? { slot: current, kcal } : null;
  const entry = sheet && data.slots.find(({ slot }) => slot.id === sheet.slot);

  /** Changes with the logs, so new suggestions start fresh, but not when a meal is only marked. */
  const eatenSoFar = data.slots.flatMap(({ logs }) => logs.map((log) => `${log.id}:${log.amount}`)).join(" ");
  const later = new Map(planDay(data.slots, data.targets.kcal, chosen).parts.map((part) => [part.slot.id, part.kcal]));

  /** Earlier meal times that were never logged. */
  const missed = data.slots.slice(0, current ? data.slots.findIndex(({ slot }) => slot.id === current) : undefined).filter(({ logs }) => !logs.length).map(({ slot }) => slot.id);

  /** After any change to the day, the next meal is open again with its new suggestions. */
  const settle = () => {
    setOpened(null);
    setPicked(null);
    setFailed(null);
  };
  const logged = (slot: string) => (id: string | undefined, name: string) => {
    settle();
    setSheet(null);
    if (id) setLast({ slot, id, name });
  };
  const landed = !!last && data.slots.some(({ logs }) => logs.some((log) => log.id === last.id));
  // Back to the top, where the numbers move, the meal is ticked and the next one is ready.
  useEffect(() => {
    if (!landed) return;
    window.scrollTo({ top: 0, behavior: calm() ? "auto" : "smooth" });
    line.current?.focus({ preventScroll: true });
  }, [landed, last?.id]);

  /** A sheet reports closing a moment later, when another may already have taken its place. */
  const close = (kind: "food" | "out" | "logged") => setSheet((now) => (now?.kind === kind ? null : now));

  const open = async (slot: string) => {
    setFailed(null);
    if (slot === data.nextSlotId) {
      setPicked(null);
      return setOpened({ slot, options });
    }
    setOpening(slot);
    const reply = await moreOptions(day, slot, 0).catch(() => null);
    setOpening(null);
    setPicked(null);
    if (reply?.ok) setOpened({ slot, options: reply.options });
    else setFailed(slot);
  };

  return (
    <div className="grid gap-4">
      <DaySummary data={data} today={isToday} chosen={chosen} />
      {isToday && data.review && <ReviewCard review={data.review} now={data.targets} />}
      <ol className="grid gap-1" aria-label="Meals">
        {data.slots.map(({ slot, logs }) => {
          if (missed.includes(slot.id)) {
            // Shown together, so a late start doesn't push the next meal off the screen.
            return slot.id !== missed[0] ? null : (
              <li key="missed" className="px-1.5 py-1.5">
                <ul aria-label="Not logged" className="flex flex-wrap gap-2 max-[379px]:gap-1.5">
                  {data.slots.filter((item) => missed.includes(item.slot.id)).map((item) => <li key={item.slot.id}><button type="button" onClick={() => void open(item.slot.id)} aria-busy={opening === item.slot.id} className="pill-quiet press min-h-11 gap-1.5 bg-card pl-3 pr-4 text-note max-[379px]:gap-0.5 max-[379px]:pl-1.5 max-[379px]:pr-2.5 shadow-float aria-busy:opacity-60"><Icon name="plus" className="size-4" />{item.slot.name}</button></li>)}
                </ul>
                {missed.includes(failed ?? "") && <Problem>Couldn&apos;t open this. Check your connection, then try again.</Problem>}
              </li>
            );
          }
          if (slot.id === current) {
            return (
              <li key={slot.id} className="my-2 first:mt-0">
                <MealTime key={`${slot.id} ${eatenSoFar}`} day={day} slot={slot} first={shown} onChoose={(value) => setPicked({ slot: slot.id, kcal: value })} onLogged={logged(slot.id)} onFood={() => setSheet({ kind: "food", slot: slot.id })} onOut={() => setSheet({ kind: "out", slot: slot.id })} />
              </li>
            );
          }
          const just = last?.slot === slot.id && logs.some((log) => log.id === last.id);
          const total = logs.reduce((sum, log) => sum + log.nutrients.kcal, 0);
          const skipped = logs.length > 0 && logs.every((log) => log.status === "skipped");
          return (
            <li key={slot.id}>
              <div ref={just ? line : undefined} tabIndex={just ? -1 : undefined} className="flex items-center px-1.5 outline-none">
                <button type="button" onClick={() => (logs.length ? setSheet({ kind: "logged", slot: slot.id }) : void open(slot.id))} aria-busy={opening === slot.id} className="press flex min-h-14 grow items-center gap-3.5 py-2 text-left aria-busy:opacity-60">
                  <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full ${logs.length && !skipped ? "bg-action text-on-action" : "bg-card shadow-float"}`}><Icon name={skipped ? "minus" : logs.length ? "check" : "plus"} className="size-4" /></span>
                  <span className="grow">
                    <span className="block font-semibold leading-snug">{slot.name}{logs.length > 0 && !skipped && <span className="sr-only"> logged</span>}</span>
                    {logs.length > 0 && <span className="block text-note leading-snug text-mute">{logs.map((log) => (log.status === "skipped" ? "Skipped" : `${portionOf(log)}${log.name}`)).join(", ")}</span>}
                  </span>
                  {logs.length > 0 && !skipped && <span className={`shrink-0 text-note tabular-nums text-mute ${just ? "max-[379px]:hidden" : ""}`}><span className="text-body font-semibold text-ink">{whole(total)}</span> kcal</span>}
                  {!logs.length && <span className="shrink-0 text-note tabular-nums text-mute">about {whole(Math.round((later.get(slot.id) ?? 0) / 10) * 10)} kcal</span>}
                </button>
                {just && <button type="button" disabled={undo.busy} onClick={() => undo.save(() => removeLog(last.id), () => { setLast(null); settle(); })} className="pill-quiet press ml-3 min-h-11 shrink-0 bg-card px-4 text-note shadow-float">Undo</button>}
              </div>
              {failed === slot.id && <Problem>Couldn&apos;t open this. Check your connection, then try again.</Problem>}
              {just && <Problem>{undo.error}</Problem>}
            </li>
          );
        })}
      </ol>
      <p role="status" className="sr-only">{last ? `${last.name} saved. ${whole(Math.abs(data.left.kcal))} kcal ${data.left.kcal >= 0 ? "left" : "over"}.` : ""}</p>
      {!current && (
        <section className="card p-[1.375rem]">
          <h2 className="text-title">{missed.length ? "That was the last meal" : "Every meal is logged"}</h2>
          <p className="mt-2 text-mute">{missed.length ? "If you ate at another time too, add it above." : !isToday ? "Tap a meal to correct it." : data.left.kcal > data.targets.kcal * 0.15 ? "There is still room today. If you're hungry, have something more and add it here." : "Nothing more to do today. If you eat something else, add it here."}</p>
          <button type="button" onClick={() => setSheet({ kind: "food", slot: data.slots.findLast(({ logs }) => logs.length)!.slot.id })} className="pill-quiet press mt-4 w-full">Add another food</button>
        </section>
      )}
      <WaterCard day={day} ml={data.waterMl} target={data.targets.waterMl} />
      <section aria-label="More" className="card divide-y divide-hair px-[1.375rem] py-1.5">
        {isToday && <WeightRow today={today} weight={data.weight} units={units} />}
        <Row href="/diet/shopping" title="Shopping list" note="Ingredients you want to buy" />
        <Row href="/diet/targets" title="Your targets" note="How the numbers are worked out" />
      </section>

      <Sheet open={sheet?.kind === "food"} onClose={() => close("food")} title={entry ? `Add to ${entry.slot.name.toLowerCase()}` : ""}>{entry && <FoodSheet day={day} slot={entry.slot} onLogged={logged(entry.slot.id)} />}</Sheet>
      <Sheet open={sheet?.kind === "out"} onClose={() => close("out")} title="I ate out">{entry && <OutSheet day={day} slot={entry.slot} planned={data.targets.kcal * entry.slot.share} onLogged={logged(entry.slot.id)} />}</Sheet>
      <Sheet open={sheet?.kind === "logged"} onClose={() => close("logged")} title={entry?.slot.name ?? ""}>{entry && <LoggedSheet entry={entry} onChanged={() => { settle(); setSheet(null); }} onEmpty={() => setLast(null)} onFood={() => setSheet({ kind: "food", slot: entry.slot.id })} />}</Sheet>
    </div>
  );
}

const Row = ({ href, title, note }: { href: "/diet/shopping" | "/diet/targets"; title: string; note: string }) => (
  <Link href={href} className="press flex min-h-16 items-center gap-4 py-2.5"><span className="grow"><span className="block font-semibold">{title}</span><span className="block text-note text-mute">{note}</span></span><Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" /></Link>
);
