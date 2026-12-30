import type { LoadType, Muscle } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { Day } from "@/lib/days";
import type { Units } from "@/lib/units";

/** Shared by the phone and the server. Moments are ISO text, so a workout can be stored and sent as it is. */
export type LoggedSet = { amount: number; loadKg: number | null; inReserve: number | null; doneAt: string };
export type LoggedExercise = {
  exerciseId: string; name: string; loadType: LoadType; timed: boolean; perSide: boolean;
  targetSets: number; low: number; high: number; restSec: number; inReserve: number; sets: LoggedSet[];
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
};
export type Swap = ExerciseCard & { reason: string };
export type PlannedItem = ExerciseCard & { sets: number; restSec: number; inReserve: number; swaps: Swap[] };

/** One planned workout with all it needs to run without a connection. */
export type Bundle = {
  owner: string; key: string; day: Day; title: string; location: string; minutes: number; recovery: boolean;
  units: Units; timeZone: string; exercises: PlannedItem[]; log: Session | null;
};
