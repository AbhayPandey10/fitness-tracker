import type { LoadType, Pattern } from "@/features/exercises/catalog";
import { isHelp, type Unlogged } from "./load";
import type { Doubt, Numbers, Usual } from "./types";

/**
 * Finds numbers that were probably mistyped, such as 800 for 80. It only ever asks: the person's answer decides.
 * Runs on the phone when a set is logged and again on the server when a workout is saved.
 * Raise TYPO_RULES when the rules change, and every workout is checked again.
 */
export const TYPO_RULES = 2;

export type SetFacts = { loadType: LoadType; name: string; timed: boolean; high: number; pattern?: Pattern; usual: Usual | null; bodyKg: number | null; /** Lifted besides the number that is typed, so 0 is a real load */ unlogged?: Unlogged | null };
type Counted = Numbers & { doubt?: string | null; confirmed?: boolean };
/** Sets in doubt don't count until the person has answered. */
export const counts = (set: Counted) => set.amount > 0 && (!set.doubt || set.confirmed === true);

const KNOWN = 3;
/** Times body weight that hardly anyone lifts, used only until there is a history. */
const LIKELY_MOST: Partial<Record<Pattern, number>> = {
  squat: 4, hinge: 4, hip_extension: 4, calf_raise: 4, shrug: 4, carry: 4, lunge: 2.5, knee_extension: 2.5, knee_flexion: 2, hip_abduction: 2.5, hip_adduction: 2.5,
  elbow_flexion: 1.2, elbow_extension: 1.2, lateral_raise: 0.8, front_raise: 0.8, rear_delt: 1, wrist: 1.2, chest_fly: 1.5,
};
const BODY = 75;
const BAND_MOST = 120;

const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) / 2)] ?? null;
const near = (value: number, goal: number, share: number) => Math.abs(value - goal) <= goal * share;

export function usualOf(sets: readonly Counted[]): Usual | null {
  const used = sets.filter(counts);
  if (!used.length) return null;
  const loads = used.flatMap(({ loadKg }) => (loadKg === null ? [] : [loadKg]));
  return { sets: used.length, loadKg: middle(loads), leastLoadKg: loads.length ? Math.min(...loads) : null, mostLoadKg: loads.length ? Math.max(...loads) : null, mostAmount: Math.max(...used.map(({ amount }) => amount)) };
}
/** Adds sets done today to what is known from before. */
export function usualWith(usual: Usual | null, today: readonly Counted[]): Usual | null {
  const now = usualOf(today);
  if (!usual || !now) return usual ?? now;
  const pick = (from: (...values: number[]) => number, a: number | null, b: number | null) => (a === null ? b : b === null ? a : from(a, b));
  return { sets: usual.sets + now.sets, loadKg: usual.loadKg ?? now.loadKg, leastLoadKg: pick(Math.min, usual.leastLoadKg, now.leastLoadKg), mostLoadKg: pick(Math.max, usual.mostLoadKg, now.mostLoadKg), mostAmount: Math.max(usual.mostAmount, now.mostAmount) };
}

/** The same as `usualOf` for a history that grows set by set, without going through all of it each time. */
export function growingUsual() {
  const loads: number[] = [];
  let [sets, mostAmount] = [0, 0];
  return {
    add(set: Counted) {
      if (!counts(set)) return;
      sets++;
      mostAmount = Math.max(mostAmount, set.amount);
      if (set.loadKg === null) return;
      let [from, to] = [0, loads.length];
      while (from < to) { const half = (from + to) >> 1; if (loads[half]! < set.loadKg) from = half + 1; else to = half; }
      loads.splice(from, 0, set.loadKg);
    },
    now: (): Usual | null => (sets ? { sets, loadKg: loads[Math.floor((loads.length - 1) / 2)] ?? null, leastLoadKg: loads[0] ?? null, mostLoadKg: loads.at(-1) ?? null, mostAmount } : null),
  };
}

export function checkSet({ amount, loadKg }: Numbers, facts: SetFacts): Doubt | null {
  return (loadKg ? checkLoad(loadKg, facts) : null) ?? checkAmount(amount, facts);
}

/** Kg that can be added to an empty bar or the body's own weight at once without it looking like a slip. */
const FIRST_KG = 10;

function checkLoad(value: number, { usual, bodyKg, pattern, unlogged, ...exercise }: SetFacts): Doubt | null {
  const help = isHelp(exercise);
  const body = bodyKg ?? BODY;
  const [least, most, mid] = [usual?.leastLoadKg ?? null, usual?.mostLoadKg ?? null, usual?.loadKg ?? null];
  // Something that was right before is right again.
  if (least !== null && most !== null && value >= least && value <= most) return null;
  const guess = (likely: (kg: number) => boolean) => [10, 100].map((by) => Math.round((value / by) * 100) / 100).find(likely) ?? null;
  if (most !== null) {
    // Few sets may just be a warm-up, so a real first working weight must not be questioned.
    const times = usual!.sets >= KNOWN ? 2.5 : 5;
    if (value >= (unlogged ? Math.max(most, FIRST_KG) : most) * times && value - most >= 10) return { field: "load", value, guess: guess((kg) => near(kg, mid ?? most, 0.5)), because: "history", against: most };
    if (mid !== null && usual!.sets >= KNOWN && near(value * 10, mid, 0.3)) return { field: "load", value, guess: Math.round(value * 1000) / 100, because: "history", against: mid };
  }
  const limit = help ? (exercise.loadType === "band" ? BAND_MOST : body) : exercise.loadType === "band" ? BAND_MOST : body * ((pattern && LIKELY_MOST[pattern]) ?? 2.5);
  // A strong person's next small step past the limit is not a slip.
  if (value <= limit || (most !== null && value <= most * 1.5)) return null;
  return { field: "load", value, guess: guess((kg) => kg >= 2 && kg <= limit / 2), because: exercise.loadType === "band" ? "range" : "body", against: Math.round(limit) };
}

function checkAmount(value: number, { usual, high, timed }: SetFacts): Doubt | null {
  const most = Math.max(usual?.mostAmount ?? 0, high);
  // A hold that runs on is usually a timer nobody stopped.
  if (timed ? value < Math.max(300, most * 5) : value < Math.max(40, most * 3)) return null;
  const guess = timed ? undefined : [10, 100].map((by) => Math.round(value / by)).find((reps) => near(reps, most, 0.5));
  return { field: "amount", value, guess: guess ?? null, because: usual && usual.mostAmount >= high ? "history" : "range", against: most };
}
