import type { Joint, LoadType, Muscle, MuscleGroup, Pattern } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { Day } from "@/lib/days";
import type { Experience, Goal } from "./options";

export type Place = "home" | "gym";

/** What the engine needs to know about an exercise. */
export type LibraryExercise = {
  id: string; name: string; primary: Muscle[]; secondary: Muscle[]; pattern: Pattern; needs: string[]; loadType: LoadType;
  tier: Tier; score: number; timed: boolean; perSide: boolean; low: number; high: number; joints: Joint[]; staple: number; easierId: string | null;
};

export type PlanInput = {
  age: number; experience: Experience; goal: Goal; priorityGroups: MuscleGroup[];
  /** 1 is Monday, 7 is Sunday */
  days: { weekday: number; place: Place }[];
  minutes: number;
  equipment: Record<Place, string[]>;
  bandKg: number[];
  limitations: Joint[];
  avoid: string[];
  startsOn: Day;
};

export type Prescription = { exerciseId: string; sets: number; low: number; high: number; restSec: number; inReserve: number };
export type DraftWorkout = { day: Day; week: number; recovery: boolean; title: string; groups: MuscleGroup[]; place: Place; minutes: number; exercises: Prescription[] };
export type DraftPhase = { position: number; name: string; aim: string; firstWeek: number; lastWeek: number; weeklySets: Partial<Record<MuscleGroup, number>> };
export type PlanSummary = { reasons: string[]; timeline: { when: string; what: string }[]; notes: string[]; weeklySets: DraftPhase["weeklySets"][] };
export type PlanDraft = { weeks: number; phases: DraftPhase[]; workouts: DraftWorkout[]; summary: PlanSummary };
