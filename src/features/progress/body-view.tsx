"use client";
import { useState } from "react";
import { Swap } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { Segmented } from "@/components/segmented";
import { addDays, formatDay, type Day } from "@/lib/days";
import { toShown, unitName, type Units } from "@/lib/units";
import { lengthShown, lengthUnit } from "./body-units";
import { EntrySheet } from "./entry-sheet";
import { paceText, weightPoints } from "./body-text";
import { LineChart, type ChartPoint } from "./line-chart";
import type { Body, BodyEntry } from "./types";

type What = "weight" | "waist" | "fat";
const FIRST = 8;

export function BodyView({ body, today, units }: { body: Body; today: Day; units: Units }) {
  const [what, setWhat] = useState<What>("weight");
  const [span, setSpan] = useState<"recent" | "all">("recent");
  const [sheet, setSheet] = useState<{ open: boolean; entry: BodyEntry | null; day: Day }>({ open: false, entry: null, day: today });
  const [whole, setWhole] = useState(false);
  const entries = [...body.entries].sort((a, b) => b.day.localeCompare(a.day));
  const last = entries.find(({ weightKg }) => weightKg !== null)?.weightKg ?? null;
  const line = (pick: (entry: BodyEntry) => number | null, unit: string): ChartPoint[] => entries.flatMap((entry) => { const value = pick(entry); return value === null ? [] : [{ day: entry.day, value, text: `${value} ${unit}`.replace(" %", "%") }]; }).reverse();
  const lines: Record<What, ChartPoint[]> = {
    weight: weightPoints(body, units),
    waist: line(({ waistCm }) => (waistCm === null ? null : lengthShown(waistCm, units)), lengthUnit(units)),
    fat: line(({ bodyFatPct }) => bodyFatPct, "%"),
  };
  const choices = ([["weight", "Weight"], ["waist", "Waist"], ["fat", "Body fat"]] as const).filter(([value]) => value === "weight" || lines[value].length).map(([value, label]) => ({ value, label }));
  const from = addDays(today, -90);
  const older = lines[what].some(({ day }) => day < from) && lines[what].filter(({ day }) => day >= from).length > 1;
  const points = older && span === "recent" ? lines[what].filter(({ day }) => day >= from) : lines[what];
  const pace = what === "weight" ? paceText(body, units) : null;
  const words = ({ weightKg, waistCm, bodyFatPct }: BodyEntry) => [weightKg !== null && `${toShown(weightKg, units)} ${unitName(units)}`, waistCm !== null && `waist ${lengthShown(waistCm, units)} ${lengthUnit(units)}`, bodyFatPct !== null && `${bodyFatPct}% fat`].filter(Boolean).join(", ");
  const logged = new Set(entries.map(({ day }) => day));
  let free = addDays(today, -1);
  while (logged.has(free)) free = addDays(free, -1);
  return (
    <>
      <button type="button" onClick={() => setSheet({ open: true, entry: entries.find(({ day }) => day === today) ?? null, day: today })} className="pill press">{entries[0]?.day === today ? "Change today's entry" : "Log your weight"}</button>
      {/* Changing the day of today's entry would move it, so an earlier day has its own way in. */}
      {entries[0]?.day === today && <button type="button" onClick={() => setSheet({ open: true, entry: null, day: free })} className="press mt-1 min-h-12 w-full font-semibold">Log another day</button>}
      {entries.length > 0 && (
        <section aria-label="Chart" className="card mt-5 p-5 pt-6">
          {choices.length > 1 && <div className="mb-5 [&_legend]:sr-only"><Segmented legend="Show" name="what" options={choices} value={what} onChange={setWhat} /></div>}
          <Swap as="div" id={`${what}-${span}`}>
            <LineChart key={`${what}-${span}`} points={points} label={choices.find(({ value }) => value === what)!.label} least={what === "weight" ? (units === "IMPERIAL" ? 6 : 3) : 4} gap={21} />
            {pace && <p className="mt-4 text-pretty">{pace}</p>}
          </Swap>
          {older && <div className="mt-5 [&_legend]:sr-only"><Segmented legend="How far back" name="span" options={[{ value: "recent", label: "3 months" }, { value: "all", label: "All" }]} value={span} onChange={setSpan} /></div>}
        </section>
      )}
      {entries.length > 0 ? (
        <section className="card mt-4 px-5 pb-1 pt-5">
          <h2 className="text-title">Entries</h2>
          <ul className="mt-1">
            {(whole ? entries : entries.slice(0, FIRST)).map((entry) => (
              <li key={entry.id} className="border-b border-hair last:border-0">
                <button type="button" onClick={() => setSheet({ open: true, entry, day: entry.day })} className="press flex min-h-16 w-full items-center gap-4 py-2.5 text-left">
                  <span className="grow"><span className="block font-semibold tabular-nums">{words(entry)}</span><span className="block text-note text-mute">{formatDay(entry.day, { weekday: "short", day: "numeric", month: "long", ...(entry.day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) })}{entry.odd ? ". Far from the days around it, so it isn't in the trend" : ""}</span></span>
                  <Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" />
                </button>
              </li>
            ))}
          </ul>
          {!whole && entries.length > FIRST && <button type="button" onClick={() => setWhole(true)} className="press min-h-14 w-full text-left font-semibold">Show all {entries.length}</button>}
        </section>
      ) : <p className="mt-5 px-1.5 text-mute">Your weight appears here as a line. A few mornings a week is enough, because only the trend matters.</p>}
      <EntrySheet open={sheet.open} onClose={() => setSheet((old) => ({ ...old, open: false }))} entry={sheet.entry} day={sheet.day} others={entries} last={last} today={today} units={units} />
    </>
  );
}
