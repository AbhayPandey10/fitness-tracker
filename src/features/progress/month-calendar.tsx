"use client";
import Link from "next/link";
import { useState } from "react";
import { Message, Swap } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { formatDay, type Day } from "@/lib/days";
import { loadMonth } from "./load-month";
import { gridOf, monthOf, shiftMonth } from "./month-grid";
import { stateText } from "./text";
import type { CalendarEntry, Month } from "./types";

/** The same marks as the week on Today: a bar for done, a dot for planned. Each has its own shape, so colour is never needed. */
type Look = "done" | "partial" | "planned" | "skipped" | "moved";
const lookOf: Record<CalendarEntry["state"], Look> = { done: "done", partial: "partial", active: "partial", planned: "planned", open: "planned", skipped: "skipped" };
const LOOKS = ["done", "partial", "planned", "skipped", "moved"] as const;
const words: Record<Look, string> = { done: "Done", partial: "Partly done", planned: "Planned", skipped: "Skipped", moved: "Moved away" };
const Mark = ({ look }: { look: Look | undefined }) => <span aria-hidden="true" className="day-mark" data-look={look} />;
const long = (day: Day) => formatDay(day, { weekday: "long", day: "numeric", month: "long" });

/** A month of training. Tapping a day says what it held, right under the month. */
export function Calendar({ today, months, first, last }: { today: Day; months: Month[]; /** The months there is something to see in */ first: string; last: string }) {
  const [month, setMonth] = useState(monthOf(today));
  const [picked, setPicked] = useState<Day | null>(null);
  const [loaded, setLoaded] = useState<Month[]>([]);
  const [lost, setLost] = useState(false);
  // What the page brings is fresher than what was fetched before.
  const known = new Map([...loaded, ...months].map((item) => [item.month, item.entries]));
  const entries = [...known.values()].flat();
  const on = (day: Day) => entries.filter((entry) => entry.day === day);
  const away = (day: Day) => entries.filter((entry) => entry.plannedFor === day && entry.day !== day);
  const lookAt = (day: Day): Look | undefined => LOOKS.find((look) => on(day).some(({ state }) => lookOf[state] === look)) ?? (away(day).length ? "moved" : undefined);
  /** A month opens on today, or on the nearest day something happened. */
  const start = (of: string) => {
    if (of === monthOf(today)) return today;
    const marked = (known.get(of) ?? []).map(({ day }) => day).sort();
    return (of < today ? marked.at(-1) : marked[0]) ?? null;
  };
  const go = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    setPicked(null);
    setLost(false);
    if (!known.has(next)) loadMonth(next).then((found) => { if (found) setLoaded((old) => [...old, found]); }, () => setLost(true));
  };
  const chosen = picked ?? start(month);
  const arrow = "press grid size-11 place-items-center rounded-full disabled:opacity-30";
  const days = gridOf(month);
  const shown = new Set(days.map((day) => day && lookAt(day)));
  const used = LOOKS.filter((look) => shown.has(look));
  const row = "flex min-h-24 w-full items-center gap-4 border-b border-hair py-4 last:border-0";
  return (
    <section aria-labelledby="month">
      <div className="flex flex-wrap items-center justify-between gap-x-2 pl-1.5">
        <h2 id="month" aria-live="polite" className="text-title"><Swap id={month}>{formatDay(`${month}-01`, { month: "long", ...(month.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) })}</Swap></h2>
        <div className="ml-auto flex">
          <button type="button" className={arrow} disabled={month <= first} onClick={() => go(-1)} aria-label="Month before"><Icon name="back" className="size-5" /></button>
          <button type="button" className={arrow} disabled={month >= last} onClick={() => go(1)} aria-label="Next month"><Icon name="back" className="size-5 rotate-180" /></button>
        </div>
      </div>
      {/* Wider than the page's own margin, so every day stays 44 px wide on the smallest phone. */}
      <Swap as="div" id={month} className="-mx-3 mt-1">
        {/* February 2027 starts on a Monday. */}
        <div aria-hidden="true" className="grid grid-cols-7 text-center text-sm text-mute">{gridOf("2027-02").slice(0, 7).map((day) => <span key={day}>{formatDay(day!, { weekday: "narrow" })}</span>)}</div>
        <div className="mt-1 grid grid-cols-7 gap-y-0.5">
          {days.map((day, index) => day ? (
            <button key={day} type="button" aria-pressed={day === chosen} aria-current={day === today ? "date" : undefined} onClick={() => setPicked(day)}
              aria-label={`${long(day)}${lookAt(day) ? `, ${words[lookAt(day)!].toLowerCase()}` : ""}`} className="cal-day press">
              <span className="cal-number">{Number(day.slice(8))}</span><Mark look={lookAt(day)} />
            </button>
          ) : <span key={index} />)}
        </div>
      </Swap>
      {used.length > 0 && <p aria-hidden="true" className="mt-3 flex flex-wrap gap-x-5 gap-y-1 px-1.5 text-note text-mute">{used.map((look) => <span key={look} className="inline-flex items-center gap-2"><Mark look={look} />{words[look]}</span>)}</p>}
      <Message role="alert" className="px-1.5 pt-3 text-note text-danger">{lost && "This month couldn't be loaded. Check your connection, then try again."}</Message>
      {chosen && (
        <div aria-live="polite" className="mt-4 rounded-card bg-well px-5">
          <Swap as="div" id={chosen}>
            {on(chosen).map((entry) => {
              const moved = entry.plannedFor && entry.plannedFor !== entry.day ? `, planned for ${formatDay(entry.plannedFor, { weekday: "long" })}` : "";
              return (
                <Link key={entry.logId ?? entry.key} href={entry.logId && (entry.state !== "active" || !entry.key) ? `/log/${entry.logId}` : `/plan/${entry.key}`} className={`press ${row}`}>
                  <span className="grow"><span className="block text-note text-mute">{long(chosen)}</span><span className="block font-semibold leading-snug">{entry.title}</span><span className="block text-note text-mute">{stateText[entry.state]}{moved}{entry.recovery ? ", recovery week" : ""}</span></span>
                  <Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" />
                </Link>
              );
            })}
            {away(chosen).map((entry) => <p key={entry.logId ?? entry.key} className={row}><span><span className="block text-note text-mute">{long(chosen)}</span><span className="block font-semibold leading-snug">{entry.title}</span><span className="block text-note text-mute">Moved to {formatDay(entry.day, { weekday: "long", day: "numeric", month: "long" })}</span></span></p>)}
            {!on(chosen).length && !away(chosen).length && <p className="flex min-h-24 flex-col justify-center py-4"><span className="text-note text-mute">{long(chosen)}</span><span className="font-semibold">{chosen > today ? "Nothing planned" : "No workout"}</span></p>}
          </Swap>
        </div>
      )}
    </section>
  );
}
