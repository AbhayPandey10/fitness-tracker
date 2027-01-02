"use client";
import { useState } from "react";
import { formatDay, type Day } from "@/lib/days";
import { nearest, place, scaleFor, stretches } from "./chart-math";

export type ChartPoint = {
  day: Day;
  value: number;
  /** The smoothed value, where a single day means little. It becomes the line, and the days stay as small dots. */
  trend?: number | null;
  /** What is said above the chart while this point is chosen, such as "64.2 kg" or "12 kg × 10". */
  text: string;
  /** A quieter second part of that line. */
  more?: string;
};

const shortDay = (day: Day, year: boolean) => formatDay(day, { day: "numeric", month: "short", ...(year && { year: "numeric" }) });

/**
 * One line against time, with one axis. Touch or drag to read a day; the reading stands above, where no finger covers it.
 * Only strokes are SVG. Dots and words are HTML, so they keep their size on every screen and grow with large text.
 */
export function LineChart({ points, label, least, gap, tick = (value) => `${value}` }: {
  points: ChartPoint[];
  /** Says what is drawn, for screen readers. */
  label: string;
  /** The smallest height of the scale, so a small change is not drawn as a big one. */
  least: number;
  /** Longer breaks than this, in days, are left open. */
  gap: number;
  tick?: (value: number) => string;
}) {
  const [chosen, setChosen] = useState<Day | null>(null);
  if (!points.length) return null;
  const found = points.findIndex(({ day }) => day === chosen);
  const index = found < 0 ? points.length - 1 : found;
  const now = points[index]!;
  const first = points[0]!, last = points.at(-1)!;
  const smooth = points.some(({ trend }) => trend != null);
  const line = points.flatMap(({ day, value, trend }) => (smooth ? (trend == null ? [] : [{ day, value: trend }]) : [{ day, value }]));
  const scale = scaleFor([...points.map(({ value }) => value), ...line.map(({ value }) => value)], least);
  const spots = place(points, scale);
  const spot = spots[index]!;
  const years = first.day.slice(0, 4) !== last.day.slice(0, 4);
  const choose = (at: number) => setChosen(points[at]!.day);
  const point = (event: React.PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    choose(nearest(spots, ((event.clientX - box.left) / box.width) * 100));
  };
  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline gap-x-2.5">
        <span className="text-[1.75rem] font-semibold leading-tight tracking-[-0.045em] tabular-nums">{now.text}</span>
        <span className="text-note text-mute">{shortDay(now.day, years)}{now.more ? `, ${now.more}` : ""}</span>
      </figcaption>
      {points.length < 2 ? <p className="mt-1.5 text-note text-mute">The line starts with your second entry.</p> : <>
      <div className="mt-3 flex gap-2.5">
        {/* The finger reads sideways and still scrolls the page up and down. */}
        <div className="chart relative h-40 grow touch-pan-y select-none" onPointerDown={point} onPointerMove={(event) => { if (event.pointerType !== "mouse" || event.buttons) point(event); }}>
          {scale.ticks.map((value) => <span key={value} aria-hidden="true" className="absolute inset-x-0 border-t border-hair" style={{ top: `${place([{ day: first.day, value }], scale)[0]!.y}%` }} />)}
          <span className="absolute inset-y-0 left-2 right-2" aria-hidden="true">
            <span className="absolute inset-y-0 w-px -translate-x-1/2 bg-(--bar-rest)" style={{ left: `${spot.x}%` }} />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              {stretches(line, gap).map((part) => part.length > 1 && <path key={part[0]!.day} d={`M${place(part, scale, first.day, last.day).map(({ x, y }) => `${x} ${y}`).join("L")}`} fill="none" stroke="var(--action)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
            </svg>
            {(smooth || points.length < 40) && spots.map(({ x, y }, at) => at !== index && <span key={points[at]!.day} className={`absolute -translate-1/2 rounded-full ${smooth ? "size-1.5 bg-(--bar-rest)" : "size-2 bg-action"}`} style={{ left: `${x}%`, top: `${y}%` }} />)}
            <span className="absolute size-3.5 -translate-1/2 rounded-full bg-action shadow-[0_0_0_3px_var(--card)]" style={{ left: `${spot.x}%`, top: `${spot.y}%` }} />
          </span>
          {/* Arrow keys and screen readers use this. It lets fingers through to the chart. */}
          <input type="range" min={0} max={points.length - 1} step={1} value={index} onChange={(event) => choose(Number(event.target.value))} aria-label={label} aria-valuetext={`${formatDay(now.day, { day: "numeric", month: "long", year: "numeric" })}: ${now.text}${now.more ? `, ${now.more}` : ""}`} className="pointer-events-none absolute inset-0 size-full opacity-0" />
        </div>
        <span aria-hidden="true" className="relative min-w-[2ch] text-[0.8125rem] leading-none tabular-nums text-mute">
          {/* The widest number holds the column open. */}
          <span className="invisible">{scale.ticks.map(tick).reduce((a, b) => (b.length > a.length ? b : a))}</span>
          {scale.ticks.map((value) => <span key={value} className="absolute right-0 -translate-y-1/2" style={{ top: `${place([{ day: first.day, value }], scale)[0]!.y}%` }}>{tick(value)}</span>)}
        </span>
      </div>
      <p aria-hidden="true" className="mt-3 flex justify-between gap-4 text-[0.8125rem] text-mute"><span>{shortDay(first.day, years)}</span><span>{shortDay(last.day, years)}</span></p>
      </>}
    </figure>
  );
}
