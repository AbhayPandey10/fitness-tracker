import { addDays, type Day } from "@/lib/days";

/**
 * Time off for being ill, hurt or away. It is neutral: it never ends a streak and doesn't count as a break for ranks.
 * Coming back still starts lighter, because the body lost the same strength whatever the reason was.
 */
export const PAUSE_REASONS = ["ill", "injury", "travel"] as const;
export type PauseReason = (typeof PAUSE_REASONS)[number];
export const PAUSE_NAMES: Record<PauseReason, string> = { ill: "Illness", injury: "Injury", travel: "Away" };

/** `to` is the last day off, or null while it is still open. */
export type Pause = { id: string; reason: PauseReason; from: Day; to: Day | null; /** The day it was added */ entered: Day };
export type Span = { from: Day; to: Day };

export const PAUSE_LIMITS = {
  /** Most days in one pause. An open one stops counting after this. */
  days: 180,
  /** How far back or ahead a pause can start */
  startWithin: 90,
  /** For the streak, days before it was added. Otherwise a missed workout could always be explained away later. */
  streakBefore: 14,
  /** Pauses kept for one person */
  most: 200,
} as const;
export const lastAllowed = (from: Day) => addDays(from, PAUSE_LIMITS.days - 1);

/** A pause ends the day before the next finished workout, also when its last day is later. `to` stays null only while it is open and still runs. */
export function settled(pause: Pause, trained: readonly Day[], today: Day): Pause {
  const back = trained.reduce<Day | null>((first, day) => (day > pause.from && day <= today && (!first || day < first) ? day : first), null);
  const ends = [back && addDays(back, -1), pause.to, lastAllowed(pause.from)].filter((day) => day !== null).sort();
  return pause.to || ends[0]! < today ? { ...pause, to: ends[0]! } : pause;
}

/** Days off as spans with an end. One that is still open runs up to today. */
export const pausedSpans = (pauses: readonly Pause[], trained: readonly Day[], today: Day): Span[] =>
  pauses.map((pause) => settled(pause, trained, today)).map(({ from, to }) => ({ from, to: to ?? today })).filter(({ from, to }) => from <= to);

/** The same for the streak, where a pause added late only reaches back so far. */
export const streakSpans = (pauses: readonly Pause[], trained: readonly Day[], today: Day): Span[] =>
  pauses.flatMap((pause) => {
    const first = addDays(pause.entered, -PAUSE_LIMITS.streakBefore);
    return pausedSpans([pause], trained, today).map(({ from, to }) => ({ from: from > first ? from : first, to })).filter(({ from, to }) => from <= to);
  });

export const isPaused = (spans: readonly Span[], day: Day) => spans.some(({ from, to }) => from <= day && day <= to);
/** The pause that covers a day. */
export const pauseOn = (pauses: readonly Pause[], day: Day) => pauses.find(({ from, to }) => from <= day && (!to || day <= to)) ?? null;
/** Whether two pauses share a day. */
export const overlaps = (a: Pick<Pause, "from" | "to">, b: Pick<Pause, "from" | "to">) => a.from <= (b.to ?? lastAllowed(b.from)) && b.from <= (a.to ?? lastAllowed(a.from));
