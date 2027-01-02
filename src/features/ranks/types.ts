import type { LoadType, Muscle, MuscleGroup } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { Numbers, SuggestionKind } from "@/features/progress/types";
import type { LoggedExercise, LoggedSet, Session } from "@/features/workout/types";
import type { Day } from "@/lib/days";
import type { RankSex, Sure } from "./config";

/** `typo` is true while a number looks mistyped and the person hasn't confirmed it. */
export type RankSet = Pick<LoggedSet, "amount" | "loadKg"> & { typo?: boolean };
export type RankLog = Pick<Session, "id" | "day"> & { exercises: (Pick<LoggedExercise, "exerciseId" | "name"> & { sets: readonly RankSet[] })[] };
export type RankExercise = { id: string; name: string; primary: readonly Muscle[]; secondary: readonly Muscle[]; timed: boolean; easierId?: string | null; loadType?: LoadType; /** 0 to 3: how often a coach would reach for it first */ staple?: number };

/** What the progression says about an exercise's next workout. Ranks never work out numbers of their own. `offer` is the harder version it would ask about. */
export type Advised = { exerciseId: string; kind: SuggestionKind; reason: string; sets: readonly Numbers[]; offer: { exerciseId: string; name: string } | null };

export type RankInput = {
  today: Day;
  sex: RankSex | null;
  /** In whole years, or null when unknown */
  age: number | null;
  /** Weigh-ins that don't look mistyped, in any order */
  weights: readonly { day: Day; kg: number }[];
  logs: readonly RankLog[];
  exercises: readonly RankExercise[];
  /** Days the person marked as ill, injured or away. They never count as a break. */
  pauses?: readonly { from: Day; to: Day }[];
  /** True in a recovery week or a pause: no next step asks for more */
  resting?: boolean;
  /** The one the person meets first comes first */
  advice?: readonly Advised[];
  /** Exercises that must not be suggested, because of an injury or because the person avoids them */
  unsafe?: ReadonlySet<string>;
  /** Exercises new to the person that suit their equipment and level. Left out, any may be suggested. */
  reachable?: ReadonlySet<string>;
};

export type Division = "III" | "II" | "I";
export type Rank = {
  tier: Tier;
  /** Null for Legendary */
  division: Division | null;
  /** "Silver II" */
  label: string;
  /** 0 to 8, where 1 is the start of Bronze. For comparing and sorting, not for showing. */
  level: number;
};

/** One of the results behind a rank. */
export type Counted = { logId: string; day: Day; exerciseId: string; name: string; amount: number; loadKg: number | null; timed: boolean; level: number; helper: boolean; sure: Sure };
export type NextStep =
  /** The workout advice, and the division it leads towards. That is null for an exercise far below the rank. */
  | { kind: "more"; exerciseId: string; name: string; reason: string; towards: string | null }
  /** The workout advice when it adds nothing: the same again, lighter, coming back */
  | { kind: "steady"; exerciseId: string; name: string; reason: string }
  /** The harder version the progression offers */
  | { kind: "harder"; exerciseId: string; name: string }
  /** These exercises can't show more: machines and the like stop at Gold I, and very many reps add nothing. `exerciseId` is one that can, if there is one. */
  | { kind: "other"; why: "machines" | "reps"; /** What the person does now */ from: string; exerciseId: string | null; name: string | null }
  /** Under 18: nothing about weight */
  | { kind: "form" }
  | { kind: "rest" | "log" | "top" };

export type GroupRank = {
  group: MuscleGroup;
  /** Null while unranked */
  current: (Rank & { /** 0 to 1, through this division */ progress: number; next: string | null }) | null;
  highest: (Rank & { day: Day }) | null;
  /** How far to trust it: the least sure result that counted */
  sure: Sure | null;
  /** Days with a workout that counts */
  sessions: number;
  missing: { workouts: number; bodyWeight: boolean };
  why: Counted[];
  /** Sets that did not count, and the reason */
  leftOut: { typos: number; noLoad: number; notRated: { exerciseId: string; name: string; /** Follows "because" */ reason: string }[] };
  nextStep: NextStep;
  /** Oldest first. `logId` is the workout that changed it, or null after a break. */
  history: { day: Day; label: string; level: number; up: boolean; logId: string | null }[];
};
export type Ranks = { version: number; groups: Record<MuscleGroup, GroupRank>; notes: RankNote[] };
export type RankNote = "sex" | "under18";

/** A rank a workout raised. `from` is null for a first rank. */
export type RankUp = { group: MuscleGroup; from: string | null; to: Rank };
/** What an exercise's page shows: the ranks of its main muscles, or why it doesn't count. */
export type ExerciseRank = { counts: true; groups: GroupRank[] } | { counts: false; /** Follows "because" */ reason: string };
