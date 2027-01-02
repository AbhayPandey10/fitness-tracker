import type { LoadType } from "@/features/exercises/catalog";
import { harderBy, isHelp } from "./load";
import { counts } from "./typos";
import type { Best, Numbers, PersonalRecord, RecordKind } from "./types";

/** Pure rules for personal records, used on the phone and on the server. Nothing is stored, so correcting a log corrects its records. */

/** Estimates are only fair for short sets. */
export const MAX_REPS = 12;
/** The heaviest single lift a set suggests (Epley). Always an estimate, never a target to test. */
export const oneRepMax = (kg: number, reps: number) => (reps <= 1 ? kg : kg * (1 + reps / 30));
const rounded = (kg: number) => Math.round(kg * 10) / 10;

type Kind = { name: string; loadType: LoadType; timed: boolean; perSide: boolean };
type Done = Numbers & { doubt?: string | null; confirmed?: boolean };
type Top = { kind: RecordKind; value: number; set: Numbers };

/** One row for each load, with the most done with it. */
export function bestsOf(sets: readonly Done[]): Best[] {
  const byLoad = new Map<number | null, Best>();
  for (const { loadKg, amount } of sets.filter(counts)) {
    const old = byLoad.get(loadKg);
    const upTo12 = amount <= MAX_REPS ? amount : null;
    byLoad.set(loadKg, { loadKg, most: Math.max(amount, old?.most ?? 0), upTo12: upTo12 === null ? (old?.upTo12 ?? null) : Math.max(upTo12, old?.upTo12 ?? 0) });
  }
  return [...byLoad.values()];
}

/** The best of each kind that makes sense for an exercise. */
export function topOf(bests: readonly Best[], exercise: Kind): Top[] {
  const help = isHelp(exercise);
  const out: Top[] = [];
  const loaded = bests.filter((best) => best.loadKg !== null);
  const hardest = [...loaded].sort((a, b) => harderBy(b.loadKg, a.loadKg, help))[0];
  if (hardest) out.push({ kind: "weight", value: hardest.loadKg!, set: { amount: hardest.most, loadKg: hardest.loadKg } });
  if (exercise.loadType === "weight" && !exercise.timed) {
    const best = loaded.filter(({ upTo12, loadKg }) => upTo12 && loadKg).map(({ loadKg, upTo12 }) => ({ value: rounded(oneRepMax(loadKg!, upTo12!)), set: { amount: upTo12!, loadKg } })).sort((a, b) => b.value - a.value)[0];
    if (best) out.push({ kind: "oneRepMax", ...best });
  }
  // With a weight, more reps only mean something at the same weight, so the hardest one is used.
  const most = hardest ?? [...bests].sort((a, b) => b.most - a.most)[0];
  if (most) out.push({ kind: exercise.timed ? "hold" : "reps", value: most.most, set: { amount: most.most, loadKg: most.loadKg } });
  return out;
}

const ORDER: RecordKind[] = ["weight", "oneRepMax", "reps", "hold"];

/** What was beaten in a workout. An exercise done for the first time has nothing to beat, so it is a starting point and not a record. */
export function newRecords(exercises: readonly (Kind & { exerciseId: string; sets: readonly Done[] })[], before: ReadonlyMap<string, readonly Best[]>): PersonalRecord[] {
  const merged = new Map<string, Kind & { exerciseId: string; sets: Done[] }>();
  for (const exercise of exercises) merged.set(exercise.exerciseId, { ...exercise, sets: [...(merged.get(exercise.exerciseId)?.sets ?? []), ...exercise.sets] });
  return [...merged.values()].flatMap(({ sets, ...exercise }): PersonalRecord[] => {
    const old = before.get(exercise.exerciseId) ?? [];
    const now = bestsOf(sets);
    if (!old.length || !now.length) return [];
    const help = isHelp(exercise);
    const base = { exerciseId: exercise.exerciseId, name: exercise.name, help, perSide: exercise.perSide };
    const was = new Map(topOf(old, exercise).map((top) => [top.kind, top]));
    const found = topOf(now, exercise).flatMap((top): PersonalRecord[] => {
      if (top.kind === "reps" || top.kind === "hold") return [];
      const earlier = was.get(top.kind);
      const better = earlier && (top.kind === "weight" ? harderBy(top.value, earlier.value, help) > 0 : top.value > earlier.value);
      return better ? [{ ...base, kind: top.kind, value: top.value, before: earlier.value, set: top.set }] : [];
    });
    // More reps than ever with a load used before, or with a harder one. Many reps with a new light weight prove little.
    const more = now.flatMap(({ loadKg, most }) => {
      const rivals = old.filter((best) => harderBy(best.loadKg, loadKg, help) >= 0);
      const beaten = Math.max(0, ...rivals.map((best) => best.most));
      return old.some((best) => best.loadKg === loadKg) && most > beaten ? [{ set: { amount: most, loadKg }, beaten }] : [];
    }).sort((a, b) => harderBy(b.set.loadKg, a.set.loadKg, help) || b.set.amount - a.set.amount)[0];
    if (more) found.push({ ...base, kind: exercise.timed ? "hold" : "reps", value: more.set.amount, before: more.beaten, set: more.set });
    return found;
  }).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
}
