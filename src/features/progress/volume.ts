import { MUSCLE_GROUPS } from "@/features/exercises/catalog";
import { weeklySets } from "@/features/plan/engine";
import type { LibraryExercise } from "@/features/plan/types";
import { addDays, weekOf, type Day } from "@/lib/days";
import type { WeekSets } from "./types";

type Dated = { day: Day; exercises: { exerciseId: string; sets: number }[] };

/** Sets for each muscle group, week by week, done and planned. Counted like the plan does: main muscles fully and helpers half. */
export function setsByWeek(planned: readonly Dated[], done: readonly Dated[], library: ReadonlyMap<string, LibraryExercise>, today: Day, weeks: number): WeekSets[] {
  const monday = weekOf(today)[0]!;
  return Array.from({ length: weeks }, (_, index) => {
    const start = addDays(monday, (index - weeks + 1) * 7);
    const inWeek = (list: readonly Dated[]) => list.filter(({ day }) => day >= start && day < addDays(start, 7));
    const [plan, did] = [inWeek(planned), inWeek(done)];
    const [planGroups, didGroups] = [weeklySets(plan, library), weeklySets(did, library)];
    const count = (list: Dated[]) => list.reduce((sum, { exercises }) => sum + exercises.reduce((all, { sets }) => all + sets, 0), 0);
    return {
      start, done: count(did), planned: count(plan),
      groups: MUSCLE_GROUPS.filter((group) => planGroups[group] || didGroups[group]).map((group) => ({ group, done: didGroups[group] ?? 0, planned: planGroups[group] ?? 0 })),
    };
  });
}
