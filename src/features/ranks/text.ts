import { GROUP_NAMES, MUSCLE_GROUPS, type MuscleGroup } from "@/features/exercises/catalog";
import type { Tier } from "@/features/exercises/difficulty";
import type { GroupRank, RankNote, Ranks } from "./types";

/** Short, true sentences for a screen or the coach. */

const STEADY = {
  rest: "Rest now. Your rank stays where it is.",
  log: "Log your next workout.",
  form: "Follow your plan, and keep every rep controlled. Good form matters more than weight.",
  top: "You are at the top. Keep training the way you do.",
};
const NOTES: Record<RankNote, string> = {
  sex: "Your sex isn't set, so these ranks use the middle of the women's and men's scales. Add it in your setup for a closer match.",
  under18: "These ranks compare you with adults, so lower tiers are normal while you're growing. Good form matters more than weight.",
};
export const noteText = (note: RankNote) => NOTES[note];

/** One tier for each muscle group, for the body map. Null is unranked. */
export const tiersByGroup = ({ groups }: Pick<Ranks, "groups">) => Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, groups[group].current?.tier ?? null])) as Record<MuscleGroup, Tier | null>;

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

export function missingText(rank: GroupRank) {
  const needs = [
    rank.missing.workouts ? `${plural(rank.missing.workouts, "more workout")} with a ${GROUP_NAMES[rank.group].toLowerCase()} exercise we can compare` : null,
    rank.missing.bodyWeight ? "your body weight" : null,
  ].filter(Boolean);
  return rank.current || !needs.length ? null : `Unranked. Still needed: ${needs.join(", and ")}.`;
}

/** Always a true sentence. Numbers and units come from the workout advice. */
export function nextStepText({ nextStep: step }: Pick<GroupRank, "nextStep">): string {
  switch (step.kind) {
    case "more": return `${step.name}: ${step.reason}${step.towards ? ` This leads towards ${step.towards}.` : ""}`;
    case "steady": return `${step.name}: ${step.reason}`;
    case "harder": return `You're ready for a harder exercise: ${step.name.toLowerCase()}.`;
    case "other": {
      if (step.why === "reps") return `More reps of ${step.from.toLowerCase()} don't raise this rank. ${step.name ? `Try ${step.name.toLowerCase()} when you feel ready.` : "A harder exercise for this muscle does."}`;
      return `Bands, cables, machines and small raises count up to Gold I. ${step.name ? `Log ${step.name.toLowerCase()} to go further.` : "Log an exercise with free weights or your own body to go further."}`;
    }
    default: return STEADY[step.kind];
  }
}
