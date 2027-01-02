import type { Unlogged } from "@/features/progress/load";
import type { LoadType, Muscle, Pattern } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { Best, Offer, Suggestion, Usual } from "@/features/progress/types";
import type { Day } from "@/lib/days";
import type { Units } from "@/lib/units";

/** Shared by the phone and the server. Moments are ISO text, so a workout can be stored and sent as it is. */
export type LoggedSet = {
  amount: number; loadKg: number | null; inReserve: number | null; doneAt: string;
  /** The person said unusual numbers are right. `doubt` and `guess` only come from the server. */
  confirmed?: boolean; doubt?: "load" | "amount" | null; guess?: number | null;
};
export type LoggedExercise = {
  exerciseId: string; name: string; loadType: LoadType; timed: boolean; perSide: boolean;
  targetSets: number;
  /** Sets the plan asked for, when a swap split them over two exercises */
  plannedSets?: number;
  low: number; high: number; restSec: number; inReserve: number; sets: LoggedSet[];
};
export type Status = "active" | "completed" | "partial" | "skipped";
export type Session = {
  id: string; plannedKey: string | null; day: Day; title: string; location: string; status: Status; notes: string;
  startedAt: string; finishedAt: string | null; editedAt: string; exercises: LoggedExercise[];
};

export type Media = { kind: string; src: string; frames: number };
/** Everything the player shows about an exercise. */
export type ExerciseCard = {
  exerciseId: string; name: string; tier: Tier; loadType: LoadType; timed: boolean; perSide: boolean; low: number; high: number;
  primary: Muscle[]; secondary: Muscle[]; instructions: string; mistakes: string[]; media: Media[];
  /** Weights or bands the person owns, in kg. Empty means any weight. */
  owned: number[];
  last: { day: Day; sets: Pick<LoggedSet, "amount" | "loadKg">[] } | null;
  // Missing in workouts a phone stored before these existed.
  pattern?: Pattern;
  /** What to start with and why. Read it through `suggestionFor`. */
  next?: Suggestion;
  /** Lighter starts for a phone that is opened without a connection after a long break */
  later?: { from: Day; next: Suggestion }[];
  /** What records and likely typing mistakes are compared with */
  bests?: Best[]; usual?: Usual | null; unlogged?: Unlogged | null;
};
export type Swap = ExerciseCard & { reason: string };
export type PlannedItem = ExerciseCard & { sets: number; restSec: number; inReserve: number; swaps: Swap[]; /** A harder or easier version, used only if the person agrees */ offer?: Offer | null };

/** One planned workout with all it needs to run without a connection. */
export type Bundle = {
  owner: string; key: string; day: Day; title: string; location: string; minutes: number; recovery: boolean;
  units: Units; timeZone: string; exercises: PlannedItem[]; log: Session | null; bodyKg?: number | null;
};
