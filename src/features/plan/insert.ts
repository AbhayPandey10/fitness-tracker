import type { MuscleGroup } from "@/features/exercises/catalog";
import { isAllowed, mainGroups, weeklySets, workoutMinutes } from "./engine";
import type { DraftWorkout, LibraryExercise, PlanInput, Prescription } from "./types";

type Keyed = DraftWorkout & { key: string };
type Situation = { workouts: Keyed[]; library: LibraryExercise[]; input: Pick<PlanInput, "limitations" | "avoid" | "equipment">; logged: ReadonlySet<string | null> };
/** `replace` is the exercise that makes room, or null to add one more. `rest` also changes later workouts with the same name. */
export type Insert = { exerciseId: string; key: string; replace: string | null; rest: boolean };
export type Inserted = { workouts: Keyed[]; count: number; minutes: [number, number]; sets: { group: MuscleGroup; from: number; to: number }[] };

/** Puts an exercise into an upcoming workout and works out what that does to its length and the week. Null when it can't go there. */
export function insertExercise({ workouts, library, input, logged }: Situation, { exerciseId, key, replace, rest }: Insert): Inserted | null {
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));
  const next = byId.get(exerciseId);
  const start = workouts.find((workout) => workout.key === key);
  if (!next || !start || logged.has(key)) return null;
  let count = 0;
  const changed = workouts.map((workout) => {
    const chosen = workout.key === key || (rest && workout.day > start.day && workout.title === start.title && workout.place === start.place);
    if (!chosen || logged.has(workout.key) || workout.exercises.some((item) => item.exerciseId === exerciseId) || !isAllowed(next, input, new Set(input.equipment[workout.place]))) return workout;
    if (replace && !workout.exercises.some((item) => item.exerciseId === replace)) return workout;
    count++;
    const fresh = { exerciseId, low: next.low, high: next.high };
    const exercises = replace ? workout.exercises.map((item) => (item.exerciseId === replace ? { ...item, ...fresh } : item)) : [...workout.exercises, { ...likeTheRest(workout), ...fresh }];
    const groups = [...new Set(exercises.flatMap((item) => { const known = byId.get(item.exerciseId); return known ? mainGroups(known).slice(0, 1) : []; }))];
    return { ...workout, exercises, groups, minutes: workoutMinutes(exercises, byId) };
  });
  const result = changed.find((workout) => workout.key === key)!;
  if (result === start) return null;
  const week = (list: Keyed[]) => weeklySets(list.filter((workout) => workout.week === start.week), byId);
  const [before, after] = [week(workouts), week(changed)];
  const sets = [...new Set([...mainGroups(next), ...(Object.keys({ ...before, ...after }) as MuscleGroup[])])].map((group) => ({ group, from: before[group] ?? 0, to: after[group] ?? 0 })).filter(({ from, to }) => from !== to);
  return { workouts: changed, count, minutes: [start.minutes, result.minutes], sets };
}

/** An extra exercise gets the same effort as its neighbours, and no more than three sets. */
function likeTheRest({ exercises }: Keyed): Pick<Prescription, "sets" | "restSec" | "inReserve"> {
  const last = exercises.at(-1);
  return { sets: Math.min(3, last?.sets ?? 3), restSec: last?.restSec ?? 60, inReserve: Math.max(2, ...exercises.map((item) => item.inReserve)) };
}

/** The most sensible place to start: a day that already trains the muscle, adding if there is time and otherwise taking the closest exercise's place. */
export function suggestPlace(situation: Situation, exerciseId: string, options: Keyed[], minutes: number): { key: string; replace: string | null } | null {
  const exercise = situation.library.find((item) => item.id === exerciseId);
  if (!exercise || !options.length) return null;
  const day = options.find((workout) => workout.groups.includes(mainGroups(exercise)[0]!)) ?? options[0]!;
  const extra = insertExercise(situation, { exerciseId, key: day.key, replace: null, rest: false });
  if (extra && extra.minutes[1] <= minutes + 2) return { key: day.key, replace: null };
  return { key: day.key, replace: closest(exercise, day, situation.library) };
}
function closest(exercise: LibraryExercise, day: Keyed, library: LibraryExercise[]) {
  const points = (id: string) => { const other = library.find((item) => item.id === id); return !other ? 0 : (other.pattern === exercise.pattern ? 4 : 0) + (other.primary[0] === exercise.primary[0] ? 3 : 0) + (mainGroups(other).includes(mainGroups(exercise)[0]!) ? 1 : 0); };
  const best = day.exercises.map((item) => ({ id: item.exerciseId, value: points(item.exerciseId) })).sort((a, b) => b.value - a.value)[0];
  return best && best.value > 0 ? best.id : null;
}
