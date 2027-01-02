import type { LoadType, MuscleGroup } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { Day } from "@/lib/days";

/** Shared by the server and the phone. Weights are always in kg, amounts are reps, or seconds for timed exercises. */

export type Numbers = { amount: number; loadKg: number | null };

/** Why the next numbers are what they are. */
export type SuggestionKind = "first" | "reps" | "load" | "repeat" | "less" | "recovery" | "return" | "check";
export type Suggestion = {
  kind: SuggestionKind;
  /** One for each planned set */
  sets: Numbers[];
  /** A short true sentence in the person's own units */
  reason: string;
};
/** An exercise to move to, used only after the person agrees. */
export type Offer = { direction: "harder" | "easier"; from: string; fromName: string; to: string; toName: string; tier: Tier; reason: string };

/** The most done with one load before now. Enough to find records and likely typos without a connection. */
export type Best = { loadKg: number | null; most: number; /** The most in a set of 1 to 12, or null */ upTo12: number | null };

/** What an exercise's numbers look like so far. Only sets that count are in here. */
export type Usual = { sets: number; loadKg: number | null; leastLoadKg: number | null; mostLoadKg: number | null; mostAmount: number };

/** A number that looks mistyped. `guess` is what was probably meant, when that is clear. */
export type Doubt = { field: "load" | "amount"; value: number; guess: number | null; /** What makes it unlikely */ because: "history" | "body" | "range"; /** The number it is compared with */ against: number };

/** The exact place of a set, with the numbers the person was asked about, so an answer never lands on a changed set. */
export type SetPlace = { workoutId: string; exercise: number; set: number } & Numbers;
export type SetCheck = SetPlace & { exerciseId: string; name: string; loadType: LoadType; timed: boolean; day: Day; doubt: "load" | "amount"; guess: number | null };

export type RecordKind = "weight" | "oneRepMax" | "reps" | "hold";
/** `value` is kg for weight and oneRepMax, reps, or seconds for hold. `oneRepMax` is always an estimate. For help, a lower weight is better. */
export type PersonalRecord = { exerciseId: string; name: string; kind: RecordKind; value: number; /** The best before, or null when listing bests */ before: number | null; set: Numbers; help: boolean; perSide: boolean };
export type DatedRecord = PersonalRecord & { day: Day; workoutId: string };

export type WorkoutState = "done" | "partial" | "active" | "skipped" | "planned" | "open";
/** `open` is an earlier workout nothing was logged for. It can still be done, moved or skipped. */
export type CalendarEntry = { state: WorkoutState; title: string; day: Day; /** The day the plan had it on, when it was done on another */ plannedFor: Day | null; logId: string | null; key: string | null; recovery: boolean };
export type Month = { month: string; entries: CalendarEntry[] };

/** Whole weeks in a row. `thisWeek` says whether the current one is already in `current`. */
export type Streak = { current: number; best: number; thisWeek: boolean };

export type GroupSets = { group: MuscleGroup; done: number; planned: number };
export type WeekSets = { start: Day; done: number; planned: number; groups: GroupSets[] };

export type ProgressWeek = { workouts: CalendarEntry[]; sets: WeekSets; streak: Streak };

/** What an exercise's line of points shows. */
export type Measure = "oneRepMax" | "load" | "help" | "reps" | "hold";
export type HistoryPoint = { workoutId: string; day: Day; value: number; best: Numbers; sets: number };
export type ExerciseHistory = { exerciseId: string; name: string; measure: Measure; perSide: boolean; points: HistoryPoint[]; records: DatedRecord[] };

export type BodyEntry = { id: string; day: Day; weightKg: number | null; waistCm: number | null; bodyFatPct: number | null; /** A weight far from its neighbours, left out of the trend */ odd: boolean };
export type Body = { entries: BodyEntry[]; trend: { day: Day; kg: number }[]; /** From the last four weeks, or null with too few weigh-ins */ perWeekKg: number | null };

export const PHOTO_VIEWS = ["front", "side", "back"] as const;
export type PhotoView = (typeof PHOTO_VIEWS)[number];
export type Photo = { id: string; day: Day; view: PhotoView; width: number; height: number };
export type Photos = { allowed: boolean; /** Why not, when not allowed */ note: string | null; photos: Photo[]; most: number };

export type Reply = { ok: true; note: string } | { ok: false; note: string; /** Ask "is this right?", then send it again with `sure` */ ask?: true };
