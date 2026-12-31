import { addDays, formatDay, weekdayOf, type Day } from "@/lib/days";
import { generatePlan, isAllowed, mainGroups, weeklySets, workoutMinutes } from "./engine";
import { weekNumber } from "./format";
import { suggestSwaps } from "./swaps";
import type { DraftPhase, DraftWorkout, LibraryExercise, PlanInput, PlanSummary } from "./types";

/**
 * Changes a plan someone is already following. Past and logged workouts are never touched, and the week number carries on.
 * adjust   keep the plan, and only fix upcoming workouts that no longer fit
 * rebuild  choose upcoming workouts again for a new goal, level or week
 * restart  a new plan from week 1
 */
export type Mode = "adjust" | "rebuild" | "restart";
type Keyed = DraftWorkout & { key: string };
type Current = { startsOn: Day; weeks: number; phases: Omit<DraftPhase, "weeklySets">[]; summary: PlanSummary; workouts: Keyed[] };
type Situation = { plan: Current; before: PlanInput; input: PlanInput; library: LibraryExercise[]; today: Day; logged: ReadonlySet<string | null>; newKey: () => string };
export type Adjusted = { workouts: Keyed[]; phases: Current["phases"]; summary: PlanSummary; notes: string[] };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const inOrder = (days: PlanInput["days"]) => [...days].sort((a, b) => a.weekday - b.weekday);
const sorted = (list: readonly string[]) => [...list].sort();

export function suggestMode(before: PlanInput, input: PlanInput): "none" | "adjust" | "rebuild" {
  const places = (days: PlanInput["days"]) => inOrder(days).map((day) => day.place);
  if (before.goal !== input.goal || before.experience !== input.experience || !same(sorted(before.priorityGroups), sorted(input.priorityGroups)) || !same(places(before.days), places(input.days))) return "rebuild";
  const parts = (value: PlanInput) => [inOrder(value.days), value.minutes, sorted(value.equipment.home), sorted(value.equipment.gym), sorted(value.limitations), sorted(value.avoid)];
  return same(parts(before), parts(input)) ? "none" : "adjust";
}

export const planIsOver = (plan: Pick<Current, "startsOn" | "weeks">, today: Day) => today >= addDays(plan.startsOn, plan.weeks * 7);
const isFixed = (workout: Keyed, { today, logged }: Situation) => workout.day < today || logged.has(workout.key);

export function adjustPlan(situation: Situation): Adjusted {
  const { plan, before, input, library } = situation;
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  const have = { home: new Set(input.equipment.home), gym: new Set(input.equipment.gym) };
  const chosen = new Map<string, LibraryExercise | null>();
  const replaced = new Map<string, number>();
  let shorter = 0;

  let workouts = plan.workouts.map((workout) => {
    if (isFixed(workout, situation)) return workout;
    const ids = new Set(workout.exercises.map((item) => item.exerciseId));
    let exercises = workout.exercises.flatMap((item) => {
      const old = byId.get(item.exerciseId);
      if (old && isAllowed(old, input, have[workout.place])) return [item];
      // The same replacement every week, so there is something to get better at.
      const key = `${workout.place}:${item.exerciseId}`;
      let next = chosen.get(key);
      if (next === undefined || (next && ids.has(next.id))) {
        next = old ? (suggestSwaps(old, library, { ...input, have: have[workout.place], exclude: ids }, 1)[0]?.exercise ?? null) : null;
        if (!chosen.has(key)) chosen.set(key, next);
      }
      const change = `${old?.name ?? "An exercise"}${next ? ` becomes ${next.name}` : " is left out"}`;
      replaced.set(change, (replaced.get(change) ?? 0) + 1);
      if (!next) return [];
      ids.add(next.id);
      return [{ ...item, exerciseId: next.id, low: next.low, high: next.high }];
    });
    if (input.minutes < before.minutes && workoutMinutes(exercises, byId) > input.minutes + 2) {
      exercises = trim(exercises, input.minutes, byId);
      shorter++;
    }
    if (same(exercises, workout.exercises)) return workout;
    return { ...workout, exercises, minutes: workoutMinutes(exercises, byId), groups: [...new Set(exercises.flatMap((item) => mainGroups(byId.get(item.exerciseId)!).slice(0, 1)))] };
  }).filter((workout) => workout.exercises.length > 0 || isFixed(workout, situation));

  const notes = [...replaced].map(([change, count]) => `${change}, in ${count} ${count === 1 ? "workout" : "workouts"}`);
  if (shorter) notes.push(`${shorter} ${shorter === 1 ? "workout is" : "workouts are"} shortened to fit ${input.minutes} minutes`);
  const [from, to] = [inOrder(before.days).map((day) => day.weekday), inOrder(input.days).map((day) => day.weekday)];
  if (!same(from, to)) {
    workouts = moveDays(workouts, from, to, situation);
    const name = (weekday: number) => formatDay(addDays("2024-01-01", weekday - 1), { weekday: "long" });
    from.forEach((weekday, index) => { if (weekday !== to[index]) notes.push(`${name(weekday)} workouts move to ${name(to[index]!)}`); });
  }
  if (!notes.length) notes.push("Every upcoming workout still fits, so nothing changes");
  return { workouts, phases: plan.phases, summary: { ...generatePlan(input, library).summary, weeklySets: setsByPhase(workouts, plan.phases, byId) }, notes };
}

export function rebuildPlan(situation: Situation): Adjusted {
  const { plan, input, library, today, newKey } = situation;
  const draft = generatePlan({ ...input, startsOn: plan.startsOn }, library);
  const kept = plan.workouts.filter((workout) => isFixed(workout, situation));
  const taken = new Set(kept.map((workout) => workout.day));
  const fresh = draft.workouts.filter((workout) => workout.day >= today && !taken.has(workout.day)).map((workout) => ({ ...workout, key: newKey() }));
  const workouts = [...kept, ...fresh].sort((a, b) => a.day.localeCompare(b.day));
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  return {
    workouts, phases: draft.phases, summary: { ...draft.summary, weeklySets: setsByPhase(workouts, draft.phases, byId) },
    notes: [`Your ${fresh.length} upcoming workouts are chosen again, from week ${weekNumber(plan.startsOn, today, plan.weeks)}`, "Exercises you swapped yourself may come back. You can swap them again"],
  };
}

/** Sets in the first full week of each phase, as the plan screens show them. */
const setsByPhase = (workouts: Keyed[], phases: Current["phases"], byId: ReadonlyMap<string, LibraryExercise>) => phases.map((phase) => weeklySets(workouts.filter((workout) => workout.week === phase.firstWeek), byId));

/** Takes sets, then the last exercises, until it fits. */
function trim(exercises: DraftWorkout["exercises"], minutes: number, byId: ReadonlyMap<string, LibraryExercise>) {
  const list = exercises.map((item) => ({ ...item }));
  while (workoutMinutes(list, byId) > minutes + 2) {
    const long = list.findLast((item) => item.sets > 2);
    if (long) long.sets--;
    else if (list.length > 2) list.pop();
    else if (list.some((item) => item.sets > 1)) list.findLast((item) => item.sets > 1)!.sets--;
    else break;
  }
  return list;
}

/** Moves each upcoming workout to the matching new weekday in the same week. It never lands in the past or on another workout. */
function moveDays(workouts: Keyed[], from: number[], to: number[], situation: Situation) {
  const { plan, today } = situation;
  const taken = new Set(workouts.filter((workout) => isFixed(workout, situation)).map((workout) => workout.day));
  const moved = workouts.map((workout) => {
    if (isFixed(workout, situation)) return workout;
    const weekday = to[from.indexOf(weekdayOf(workout.day))];
    const start = addDays(plan.startsOn, (workout.week - 1) * 7);
    const wanted = weekday && Array.from({ length: 7 }, (_, index) => addDays(start, index)).find((day) => weekdayOf(day) === weekday);
    let day = wanted && wanted >= today ? wanted : workout.day;
    while (taken.has(day)) day = addDays(day, 1);
    taken.add(day);
    return { ...workout, day, week: weekNumber(plan.startsOn, day, plan.weeks) };
  });
  return moved.sort((a, b) => a.day.localeCompare(b.day));
}
