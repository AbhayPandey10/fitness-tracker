import { toShown, unitName, type Units } from "@/lib/units";
import type { CalendarEntry, Doubt, Measure, Numbers, PersonalRecord, Streak } from "./types";

/** Every sentence about numbers, in one place. Runs on the phone too, so nothing here may need the server. */
const weight = (kg: number, units: Units) => `${toShown(kg, units)} ${unitName(units)}`;
export const seconds = (count: number) => (count < 120 ? `${count} s` : `${Math.floor(count / 60)} min${count % 60 ? ` ${count % 60} s` : ""}`);
const reps = (count: number) => `${count} ${count === 1 ? "rep" : "reps"}`;

/** "12 kg × 10", "14 reps" or "45 s" */
export const numbersText = ({ amount, loadKg }: Numbers, timed: boolean, units: Units) => (loadKg === null ? (timed ? seconds(amount) : reps(amount)) : `${weight(loadKg, units)} × ${timed ? seconds(amount) : amount}`);

/** The number of a record, and what it is. An estimated maximum always says so. */
export function recordText({ kind, value, set, help, perSide }: PersonalRecord, units: Units): { value: string; what: string } {
  const side = perSide ? " each side" : "";
  if (kind === "oneRepMax") return { value: weight(value, units), what: `Estimated one-rep max, from ${numbersText(set, false, units)}` };
  if (kind === "weight") return { value: `${weight(value, units)} × ${set.amount}`, what: `${help ? "Least help" : "Heaviest"}${side}` };
  const load = set.loadKg === null ? "" : ` with ${weight(set.loadKg, units)}${help ? " of help" : ""}`;
  return kind === "hold" ? { value: seconds(value), what: `Longest hold${load}${side}` } : { value: reps(value), what: `Most reps${load}${side}` };
}
export const beforeText = ({ kind, before }: PersonalRecord, units: Units) => (before === null ? null : `Before: ${kind === "hold" ? seconds(before) : kind === "reps" ? reps(before) : weight(before, units)}`);

/** What a point on an exercise's line means. */
export const measureText: Record<Measure, { title: string; note: string }> = {
  oneRepMax: { title: "Estimated one-rep max", note: "Worked out from your best set each day. It is an estimate, and there is no need to test it." },
  load: { title: "Heaviest weight", note: "The heaviest set of each day." },
  help: { title: "Help used", note: "The least help you used each day. Lower is harder." },
  reps: { title: "Most reps", note: "The best set of each day." },
  hold: { title: "Longest hold", note: "The best set of each day." },
};
export const measureValue = (measure: Measure, value: number, units: Units) => (measure === "hold" ? seconds(value) : measure === "reps" ? reps(value) : weight(value, units));

/** One week is not a row yet. */
export const streakText = ({ current }: Streak) => (current >= 2 ? `${current} weeks in a row` : null);

export const stateText: Record<CalendarEntry["state"], string> = { done: "Done", partial: "Partly done", active: "Started", skipped: "Skipped", planned: "Planned", open: "Still open" };

/** The question for a number that was probably mistyped. It never says the person is wrong. */
export function doubtText({ field, value, against, because }: Doubt, timed: boolean, units: Units) {
  const show = (number: number) => (field === "load" ? weight(number, units) : timed ? seconds(number) : reps(number));
  return { ask: `${show(value)}? That looks like a typo.`, why: because === "history" ? `So far you have logged about ${show(against)}.` : "That is far outside the usual range for this exercise.", show };
}
