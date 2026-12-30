import { canDo, GROUP_NAMES, JOINTS, MUSCLES, type MuscleGroup } from "@/features/exercises/catalog";
import { tierIndex } from "@/features/exercises/difficulty";
import { addDays, weekdayOf } from "@/lib/days";
import type { Experience } from "./options";
import { EXTRA, TOP_UP, weekTemplate, type Session, type Slot } from "./templates";
import type { DraftPhase, DraftWorkout, LibraryExercise, PlanDraft, PlanInput, Prescription } from "./types";

/** Change this when the rules below change, so saved plans show which rules made them. */
export const ENGINE_VERSION = 1;
export const WEEKS = 12;
const RECOVERY_WEEKS = new Set([4, 8]);
const PHASES = [
  { name: "Learn", aim: "Get the movements right and leave plenty in reserve.", firstWeek: 1, lastWeek: 4 },
  { name: "Build", aim: "More work and harder versions, still with clean reps.", firstWeek: 5, lastWeek: 8 },
  { name: "Push", aim: "Your hardest versions, stopping just short of your limit.", firstWeek: 9, lastWeek: 12 },
];

/** Per phase: the difficulty aimed for, the hardest allowed, and sets for each exercise. */
const LEVELS: Record<Experience, { aim: number[]; cap: number[]; sets: number[]; weeklyMax: number }> = {
  new: { aim: [1, 1, 2], cap: [2, 2, 3], sets: [2, 3, 4], weeklyMax: 14 },
  some: { aim: [1, 2, 3], cap: [3, 3, 4], sets: [3, 3, 4], weeklyMax: 16 },
  steady: { aim: [2, 3, 3], cap: [4, 4, 5], sets: [3, 4, 4], weeklyMax: 20 },
  advanced: { aim: [3, 3, 4], cap: [5, 5, 6], sets: [4, 4, 5], weeklyMax: 22 },
};
/** The hardest tier each level ever meets in a plan. Swaps use the same limit. */
export const LEVEL_CAP = Object.fromEntries(Object.entries(LEVELS).map(([level, { cap }]) => [level, Math.max(...cap)])) as Record<Experience, number>;
/** Groups made of several large muscles can take more sets in total. */
const ROOM: Partial<Record<MuscleGroup, number>> = { back: 1.6, shoulders: 1.6, glutes: 1.3 };
const MAX_EXERCISES = [[20, 3], [30, 4], [45, 6], [60, 7], [75, 8], [90, 9]] as const;
/** Small side movements that must never stand in for a main lift. */
const NOT_A_SUBSTITUTE = new Set(["hip_adduction", "hip_abduction", "conditioning", "carry"]);
const WARM_UP = 300;
const MIN_SETS = 2;

type Picked = { slot: Slot; exercise: LibraryExercise; sets: number };
const groupOf = (muscle: LibraryExercise["primary"][number]) => MUSCLES[muscle].group;
export const mainGroups = (exercise: LibraryExercise) => [...new Set(exercise.primary.map(groupOf))];

/** Hard rules. Nothing that fails these can ever be prescribed. */
export function isAllowed(exercise: LibraryExercise, input: Pick<PlanInput, "limitations" | "avoid">, have: ReadonlySet<string>) {
  return canDo(exercise.needs, have) && !input.avoid.includes(exercise.id) && !exercise.joints.some((joint) => input.limitations.includes(joint));
}

function restFor(slot: Slot, input: PlanInput) {
  if (slot.size === "core") return 45;
  if (slot.size === "small") return input.goal === "fat_loss" ? 45 : 60;
  return input.goal === "strength" ? 150 : input.goal === "fat_loss" || input.goal === "fitness" ? 75 : 90;
}

export function workoutMinutes(exercises: Pick<Prescription, "exerciseId" | "sets" | "low" | "high" | "restSec">[], library: ReadonlyMap<string, Pick<LibraryExercise, "timed" | "perSide">>) {
  const seconds = exercises.reduce((sum, { exerciseId, sets, low, high, restSec }) => {
    const exercise = library.get(exerciseId);
    const middle = (low + high) / 2;
    const work = (exercise?.timed ? middle : middle * 3.5) * (exercise?.perSide ? 2 : 1);
    return sum + sets * (work + restSec) + 30;
  }, WARM_UP);
  return Math.round(seconds / 60);
}

/** Puts sessions on the chosen weekdays so the same muscles are not trained on back-to-back days when it can be avoided. */
function arrange(sessions: Session[], days: PlanInput["days"]) {
  const sorted = [...days].sort((a, b) => a.weekday - b.weekday);
  const trained = sessions.map((session) => new Set(session.slots.slice(0, 5).filter((slot) => slot.size !== "core").map((slot) => slot.group)));
  let best: number[] = [];
  let lowest = Infinity;
  const visit = (order: number[], cost: number) => {
    if (cost >= lowest) return;
    if (order.length === sessions.length) {
      const wrap = sorted.length > 1 && sorted.at(-1)!.weekday - sorted[0]!.weekday === 6 ? overlap(order.at(-1)!, order[0]!) : 0;
      if (cost + wrap < lowest) [best, lowest] = [order, cost + wrap];
      return;
    }
    for (let next = 0; next < sessions.length; next++) {
      if (order.includes(next)) continue;
      const at = order.length;
      const close = at > 0 && sorted[at]!.weekday - sorted[at - 1]!.weekday === 1;
      visit([...order, next], cost + (close ? overlap(order[at - 1]!, next) : 0));
    }
  };
  const overlap = (a: number, b: number) => [...trained[a]!].filter((group) => trained[b]!.has(group)).length;
  visit([], 0);
  return sorted.map((day, index) => ({ ...day, session: sessions[best[index]!]! }));
}

function choose(slot: Slot, options: { library: LibraryExercise[]; have: ReadonlySet<string>; input: PlanInput; phase: number; usedToday: Set<string>; usedThisWeek: Set<string>; before?: LibraryExercise }) {
  const { library, have, input, phase, usedToday, usedThisWeek, before } = options;
  const level = LEVELS[input.experience];
  const easier = input.age >= 60 ? 1 : 0;
  const aim = level.aim[phase]! - easier;
  const cap = level.cap[phase]! - easier;
  const allowed = library.filter((exercise) => !usedToday.has(exercise.id) && isAllowed(exercise, input, have) && mainGroups(exercise).includes(slot.group) && tierIndex(exercise.tier) <= cap);
  const exact = allowed.filter((exercise) => slot.patterns.includes(exercise.pattern) && (!slot.muscles || exercise.primary.some((muscle) => slot.muscles!.includes(muscle))));
  const loose = allowed.filter((exercise) => slot.patterns.includes(exercise.pattern));
  // Conditioning must stay conditioning: a plank is not a stand-in for it.
  const others = allowed.filter((exercise) => !NOT_A_SUBSTITUTE.has(exercise.pattern) && groupOf(exercise.primary[0]!) === slot.group && exercise.primary[0] !== "lower_back");
  const pool = exact.length ? exact : loose.length ? loose : slot.patterns.includes("conditioning") ? [] : others;

  // A second-choice pattern is only worth it if the session does not already have it.
  const doneToday = new Set(library.filter((exercise) => usedToday.has(exercise.id)).map((exercise) => exercise.pattern));
  const fresh = slot.size === "big" ? pool : pool.filter((exercise) => exercise.pattern === slot.patterns[0] || !doneToday.has(exercise.pattern));

  const value = (exercise: LibraryExercise) => {
    const tier = tierIndex(exercise.tier);
    const grows = exercise.loadType === "weight" || exercise.loadType === "assist";
    let points = exercise.staple * 3;
    // Anything that can be loaded stays useful at a low tier. Other exercises must be hard enough by themselves.
    points -= grows ? Math.max(0, tier - aim) * 2 : Math.abs(tier - aim) * 3;
    if (slot.size === "big" && grows) points += input.goal === "strength" ? 6 : 3;
    if (exercise.loadType === "band") points += 1;
    if (input.goal === "strength" && slot.size === "big" && exercise.needs.includes("barbell")) points += 3;
    points -= slot.patterns.includes(exercise.pattern) ? slot.patterns.indexOf(exercise.pattern) * 4 : 10;
    if (groupOf(exercise.primary[0]!) === slot.group) points += 3;
    if (usedThisWeek.has(exercise.id)) points -= 7;
    // Keep what a person has been learning, or step up to its harder version.
    if (before) {
      if (exercise.id === before.id) points += grows ? 8 : 2;
      else if (exercise.easierId === before.id) points += 9;
    }
    return points;
  };
  return fresh.map((exercise) => ({ exercise, points: value(exercise) })).sort((a, b) => b.points - a.points || a.exercise.id.localeCompare(b.exercise.id))[0]?.exercise;
}

function prescribe({ slot, exercise, sets }: Picked, input: PlanInput, phase: number): Prescription {
  let { low, high } = exercise;
  if (input.goal === "strength" && slot.size === "big" && exercise.loadType === "weight" && !exercise.timed && input.experience !== "new") [low, high] = phase === 2 ? [4, 6] : [5, 8];
  const careful = input.limitations.length > 0 || input.age >= 60 || input.age < 18;
  const inReserve = Math.max([3, 2, slot.size === "big" ? 2 : 1][phase]!, careful ? 2 : 0);
  return { exerciseId: exercise.id, sets, low, high, restSec: restFor(slot, input), inReserve };
}

/** Sets per muscle group in a week. Main muscles count fully and helpers count half. */
export function weeklySets(workouts: { exercises: Pick<Prescription, "exerciseId" | "sets">[] }[], library: ReadonlyMap<string, LibraryExercise>) {
  const total: Partial<Record<MuscleGroup, number>> = {};
  for (const { exerciseId, sets } of workouts.flatMap((workout) => workout.exercises)) {
    const exercise = library.get(exerciseId);
    if (!exercise) continue;
    const main = mainGroups(exercise);
    for (const group of main) total[group] = (total[group] ?? 0) + sets;
    for (const group of new Set(exercise.secondary.map(groupOf))) if (!main.includes(group)) total[group] = (total[group] ?? 0) + sets / 2;
  }
  return total;
}

export function generatePlan(input: PlanInput, exercises: LibraryExercise[]): PlanDraft {
  if (!input.days.length) throw new Error("Choose at least one training day");
  const library = [...exercises].sort((a, b) => a.id.localeCompare(b.id));
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  const have = { home: new Set(input.equipment.home), gym: new Set(input.equipment.gym) };
  const level = LEVELS[input.experience];
  const week = arrange(weekTemplate(input.days.length, input.goal), input.days);
  const most = MAX_EXERCISES.findLast(([minutes]) => input.minutes >= minutes)?.[1] ?? 3;
  const missing = new Set<MuscleGroup>();
  let previous: (LibraryExercise | undefined)[][] = [];

  const phases = PHASES.map((details, phase) => {
    const usedThisWeek = new Set<string>();
    const gentle = phase === 0 && input.experience === "new";
    const picks = week.map(({ session, place }, dayIndex) => {
      const usedToday = new Set<string>();
      const extra = extraSlots(session, input.priorityGroups);
      const pick = (slot: Slot, slotIndex: number): Picked | undefined => {
        const exercise = choose(slot, { library, have: have[place], input, phase, usedToday, usedThisWeek, before: previous[dayIndex]?.[slotIndex] });
        if (!exercise) {
          if (!slot.patterns.includes("conditioning")) missing.add(slot.group);
          return undefined;
        }
        usedToday.add(exercise.id);
        usedThisWeek.add(exercise.id);
        const wanted = level.sets[phase]! - (slot.size === "big" ? 0 : input.experience === "new" ? 0 : 1) + (input.priorityGroups.includes(slot.group) && !gentle ? 1 : 0);
        return { slot, exercise, sets: Math.min(5, Math.max(MIN_SETS, wanted)) };
      };
      const slots = [...session.slots.slice(0, 3), ...extra, ...session.slots.slice(3)];
      const chosen = slots.map(pick);
      for (const [index, slot] of TOP_UP.entries()) if (chosen.filter(Boolean).length < 3) chosen[slots.length + index] = pick(slot, slots.length + index);
      return chosen;
    });
    previous = picks.map((day) => day.map((pick) => pick?.exercise));

    const days = picks.map((day) => fitTime(day.filter((pick) => pick !== undefined).slice(0, gentle ? Math.min(most, Math.max(4, most - 1)) : most), input, phase, byId));
    limitWeek(days, level.weeklyMax, input.priorityGroups, byId);
    const sessions = days.map((day) => ({ exercises: day.map((pick) => prescribe(pick, input, phase)) }));
    return { details, sessions, sets: weeklySets(sessions, byId) };
  });

  // A group is only missing if no exercise all plan had it as a main muscle.
  for (const item of phases.flatMap(({ sessions }) => sessions).flatMap(({ exercises: list }) => list)) for (const group of mainGroups(byId.get(item.exerciseId)!)) missing.delete(group);

  const workouts: DraftWorkout[] = [];
  for (let offset = 0; offset < WEEKS * 7; offset++) {
    const day = addDays(input.startsOn, offset);
    const index = week.findIndex(({ weekday }) => weekday === weekdayOf(day));
    if (index < 0) continue;
    const number = Math.floor(offset / 7) + 1;
    const phase = phases.find(({ details }) => number <= details.lastWeek)!;
    const recovery = RECOVERY_WEEKS.has(number);
    // The last full week before recovery adds one set to the first two exercises.
    const extra = number === phase.details.firstWeek + 2 && input.minutes >= 30;
    const list = phase.sessions[index]!.exercises.map((item, position) => ({
      ...item,
      sets: recovery ? Math.max(1, Math.ceil(item.sets / 2)) : extra && position < 2 ? Math.min(5, item.sets + 1) : item.sets,
      inReserve: recovery ? 4 : item.inReserve,
    }));
    workouts.push({
      day, week: number, recovery, title: week[index]!.session.title, place: week[index]!.place, exercises: list, minutes: workoutMinutes(list, byId),
      groups: [...new Set(list.map((item) => groupOf(byId.get(item.exerciseId)!.primary[0]!)))],
    });
  }

  return {
    weeks: WEEKS,
    phases: phases.map(({ details, sets }, position): DraftPhase => ({ ...details, position, weeklySets: sets })),
    workouts,
    summary: { reasons: reasons(input), timeline: timeline(input), notes: notes(input, missing, byId, workouts), weeklySets: phases.map(({ sets }) => sets) },
  };
}

/** One more exercise for a priority muscle, on days that already train it. */
function extraSlots(session: Session, priority: MuscleGroup[]): Slot[] {
  const early = session.slots.slice(0, 5);
  const group = priority.find((item) => early.some((slot) => slot.group === item));
  const extra = group && EXTRA[group].find((slot) => !early.some((own) => own.group === group && own.patterns[0] === slot.patterns[0]));
  return extra ? [extra] : [];
}

/** Removes sets, then whole exercises, from the end until the session fits. */
function fitTime(day: Picked[], input: PlanInput, phase: number, byId: ReadonlyMap<string, LibraryExercise>) {
  const picks = [...day];
  const tooLong = () => workoutMinutes(picks.map((pick) => prescribe(pick, input, phase)), byId) > input.minutes + 2;
  while (tooLong()) {
    const trim = picks.findLast((pick) => pick.slot.size !== "big" && pick.sets > MIN_SETS) ?? picks.findLast((pick) => pick.sets > MIN_SETS + 1);
    const last = picks.findLast((pick) => pick.sets > MIN_SETS);
    if (trim) trim.sets -= 1;
    else if (picks.length > 3) picks.pop();
    else if (last) last.sets -= 1;
    else if (picks.length > 2) picks.pop();
    else if (picks.some((pick) => pick.sets > 1)) picks.findLast((pick) => pick.sets > 1)!.sets -= 1;
    else break;
  }
  return picks;
}

/** Keeps every muscle group under its weekly limit, taking sets from the busiest days' later exercises. */
function limitWeek(days: Picked[][], max: number, priority: MuscleGroup[], byId: ReadonlyMap<string, LibraryExercise>) {
  const settled = new Set<MuscleGroup>();
  for (let guard = 0; guard < 300; guard++) {
    const total = weeklySets(days.map((day) => ({ exercises: day.map(({ exercise, sets }) => ({ exerciseId: exercise.id, sets })) })), byId);
    const over = (Object.keys(total) as MuscleGroup[]).find((group) => !settled.has(group) && total[group]! > max * (ROOM[group] ?? 1) + (priority.includes(group) ? 4 : 0));
    if (!over) return;
    const candidates = days.flatMap((day) => day.map((pick, index) => ({ day, pick, index }))).filter(({ pick }) => mainGroups(pick.exercise).includes(over));
    const target = candidates.sort((a, b) => b.pick.sets - a.pick.sets || b.index - a.index)[0];
    if (!target) settled.add(over);
    else if (target.pick.sets > MIN_SETS) target.pick.sets -= 1;
    else if (target.day.length > 3) target.day.splice(target.index, 1);
    else settled.add(over);
  }
}

const listNames = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

function reasons(input: PlanInput) {
  const out = [`${input.days.length} ${input.days.length === 1 ? "day" : "days"} a week, each up to about ${input.minutes} minutes, on the days you chose.`];
  if (input.goal === "v_taper") out.push("Shoulders and back get the most work, because width there makes your waist look smaller.");
  if (input.goal === "muscle") out.push("Each muscle gets enough hard sets across the week to grow, with days to recover in between.");
  if (input.goal === "strength") out.push("Main lifts come first, with lower reps and longer rests.");
  if (input.goal === "fat_loss") out.push("Strength work protects your muscle while you lose fat, with short rests to keep you moving.");
  if (input.goal === "fitness") out.push("A mix of strength, balance and work that raises your heart rate.");
  if (input.priorityGroups.length) out.push(`Extra work for your ${listNames(input.priorityGroups.map((group) => GROUP_NAMES[group].toLowerCase()))}.`);
  if (input.experience === "new") out.push("It starts light so your joints and technique can catch up before it gets hard.");
  if (input.limitations.length) out.push(`Exercises that load your ${listNames(input.limitations.map((joint) => JOINTS[joint].toLowerCase()))} most are left out.`);
  return out;
}

function timeline(input: PlanInput) {
  const beginner = input.experience === "new" || input.experience === "some";
  const later = {
    v_taper: beginner ? "Shoulders and back visibly wider, if you train and eat consistently. A full V-shape usually takes two years or more." : "Small, steady changes in width. At your level a year of work shows more than twelve weeks.",
    muscle: beginner ? "Clearly more muscle in photos and clothes. The first year brings the fastest gains." : "Slow gains, easiest to see in your logged numbers.",
    fat_loss: "Steady loss at a safe pace that you can keep up. The waist is often the last place to change.",
    strength: beginner ? "Much stronger on every main lift, mostly from practice at first." : "Modest increases on your main lifts.",
    fitness: "Everyday things such as stairs and carrying feel easier, and training feels normal.",
  }[input.goal];
  return [
    { when: "Weeks 1 to 4", what: "Movements feel smoother. Some muscle soreness is normal at first." },
    { when: "Weeks 5 to 12", what: "More reps, harder versions, and the first changes you can feel." },
    { when: "6 to 12 months", what: later },
  ];
}

function notes(input: PlanInput, missing: ReadonlySet<MuscleGroup>, byId: ReadonlyMap<string, LibraryExercise>, workouts: DraftWorkout[]) {
  const out: string[] = [];
  const used = new Set(workouts.flatMap((workout) => workout.exercises.map((item) => item.exerciseId)));
  if (missing.size) out.push(`Nothing in the library fits your ${listNames([...missing].map((group) => GROUP_NAMES[group].toLowerCase()))} with your equipment and limits. Adding equipment in settings can change that.`);
  const lightWork = [...used].some((id) => ["lateral_raise", "rear_delt"].includes(byId.get(id)!.pattern) && byId.get(id)!.loadType === "band");
  if (lightWork && input.bandKg.length && Math.min(...input.bandKg) >= 15) out.push(`A ${Math.min(...input.bandKg)} kg band is heavy for side raises and face pulls. Leave slack in it, or use a lighter band.`);
  if (input.limitations.length) out.push("Stop any exercise that causes sharp pain, and see a doctor or physiotherapist about an injury that isn't improving.");
  if (input.days.length === 7) out.push("Seven days leaves no full rest day. Take one off whenever you feel worn down.");
  return out;
}

