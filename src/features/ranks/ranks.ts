import { MUSCLE_GROUPS, MUSCLES, type Muscle, type MuscleGroup } from "@/features/exercises/catalog";
import { isPaused } from "@/features/pause/pause";
import { addDays, type Day } from "@/lib/days";
import { NOT_RATED, RANKS_VERSION, RATINGS, RULES } from "./config";
import { nextLevel, progressIn, rankOf, setLevel } from "./strength";
import type { Counted, GroupRank, NextStep, RankExercise, RankInput, RankLog, Ranks } from "./types";

/**
 * Works out every rank from all completed logs, from the first day on. Nothing is stored in between, so editing or deleting a log
 * and running it again always gives the right answer. The same input always gives the same ranks.
 */

const known = new WeakMap<readonly Muscle[], ReadonlySet<MuscleGroup>>();
/** Asked many times for the same exercises, so each answer is kept as long as its list. */
function groupsOf(muscles: readonly Muscle[]) {
  const groups = known.get(muscles) ?? new Set<MuscleGroup>(muscles.map((muscle) => MUSCLES[muscle].group));
  known.set(muscles, groups);
  return groups;
}
const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** The body weight of that day: the last weigh-in by then, or the first one after. Later changes never touch earlier results. */
function weightOn(weights: RankInput["weights"], day: Day) {
  let before: (typeof weights)[number] | undefined, after: (typeof weights)[number] | undefined;
  for (const item of weights) {
    if (!(item.kg > 0)) continue;
    if (item.day <= day) { if (!before || item.day >= before.day) before = item; }
    else if (!after || item.day < after.day) after = item;
  }
  return (before ?? after)?.kg ?? null;
}

/** Goes through the days without training and gives what is lost by each of them. Nothing for the first weeks, and ill, injured or away days don't count. */
function* lossOver(from: Day, to: Day, pauses: NonNullable<RankInput["pauses"]>) {
  if (daysBetween(from, to) <= RULES.breakDays) return;
  const near = pauses.filter((pause) => pause.to > from && pause.from <= to);
  let off = 0;
  for (let day = addDays(from, 1); day <= to; day = addDays(day, 1)) {
    if (isPaused(near, day)) continue;
    off++;
    const loss = Math.min(RULES.breakMost, Math.max(0, off - RULES.breakDays) / RULES.daysPerDivision / 3);
    if (loss) yield { day, loss };
    if (loss === RULES.breakMost) return;
  }
}

const averaged = (why: Counted[]) => {
  const least = Math.min(...why.map((item) => item.level));
  return { level: why.reduce((sum, item) => sum + Math.min(item.level, least + RULES.mostAbove), 0) / why.length, why };
};
const better = (a: Counted, b: Counted) => b.level - a.level || (a.day < b.day ? 1 : a.day > b.day ? -1 : 0) || (a.exerciseId < b.exerciseId ? -1 : 1);

/**
 * The average of the three best days. Each day gives its best result, and a day above the lowest of the three counts only a little more.
 * At most one of them comes from a helper muscle. Every part of this can only rise when a set gets better.
 */
export function bestThree(results: readonly Counted[]): { level: number; why: Counted[] } | null {
  const main = new Map<Day, Counted>(), helper = new Map<Day, Counted>();
  for (const item of results) {
    const days = item.helper ? helper : main;
    const now = days.get(item.day);
    if (!now || better(item, now) < 0) days.set(item.day, item);
  }
  const own = [...main.values()].sort(better);
  const choices = own.length >= RULES.results ? [own.slice(0, RULES.results)] : [];
  for (const item of helper.values()) {
    const others = own.filter((one) => one.day !== item.day).slice(0, RULES.results - 1);
    if (others.length === RULES.results - 1) choices.push([...others, item]);
  }
  return choices.map(averaged).reduce<ReturnType<typeof averaged> | null>((best, one) => (!best || one.level > best.level ? one : best), null);
}

type Work = { logId: string; day: Day; /** Has a rated result with this as a main muscle */ main: boolean; results: Counted[] };

/** A log with the body weight of its day */
type Weighed = RankLog & { kg: number | null };

function readGroup(group: MuscleGroup, input: RankInput, logs: readonly Weighed[], library: ReadonlyMap<string, RankExercise>) {
  const leftOut = { typos: 0, noLoad: 0, notRated: new Map<string, string>() };
  const work: Work[] = [];
  let bodyWeight = false;
  for (const log of logs) {
    const { kg } = log;
    const found = new Map<string, Counted>();
    let trained = false, main = false;
    for (const logged of log.exercises) {
      const exercise = library.get(logged.exerciseId);
      if (!exercise || !logged.sets.some((set) => set.amount > 0)) continue;
      const helper = !groupsOf(exercise.primary).has(group);
      if (helper && !groupsOf(exercise.secondary).has(group)) continue;
      trained = true;
      const rating = RATINGS[exercise.id];
      if (!rating) {
        if (!helper) leftOut.notRated.set(exercise.id, exercise.name);
        continue;
      }
      // A helper muscle borrows the level the exercise shows for its own main muscle.
      const judged = helper ? (Object.keys(rating.of)[0] as MuscleGroup) : group;
      if (!rating.of[judged]) continue;
      for (const set of logged.sets) {
        if (set.amount <= 0) continue;
        if (set.typo) { if (!helper) leftOut.typos++; continue; }
        if (!rating.steps && rating.load && set.loadKg === null) { if (!helper) leftOut.noLoad++; continue; }
        if (kg === null) { bodyWeight = true; continue; }
        const level = setLevel(exercise.id, judged, set, exercise.timed, kg, input.sex);
        if (level === null) continue;
        if (!helper) main = true;
        const worth = helper ? level - RULES.helperLoss : level;
        if (worth < 0) continue;
        const key = `${exercise.id}:${helper}`;
        if ((found.get(key)?.level ?? -1) < worth) found.set(key, { logId: log.id, day: log.day, exerciseId: exercise.id, name: exercise.name, amount: set.amount, loadKg: set.loadKg, timed: exercise.timed, level: worth, helper, sure: rating.sure });
      }
    }
    if (trained) work.push({ logId: log.id, day: log.day, main, results: [...found.values()] });
  }
  return { work, bodyWeight, leftOut: { typos: leftOut.typos, noLoad: leftOut.noLoad, notRated: [...leftOut.notRated].map(([exerciseId, name]) => ({ exerciseId, name, reason: notRatedReason(exerciseId) })) } };
}

/** Results of the last weeks among the first `count` workouts, which are in day order. */
function recent(work: readonly Work[], count: number, day: Day, since: Day) {
  const from = addDays(day, -RULES.recentDays);
  let start = count;
  while (start > 0 && work[start - 1]!.day > from && work[start - 1]!.day >= since) start--;
  return work.slice(start, count).flatMap((item) => item.results);
}

const SURE = ["low", "medium", "high"] as const;

function rankGroup(group: MuscleGroup, input: RankInput, logs: readonly Weighed[], library: ReadonlyMap<string, RankExercise>): GroupRank {
  const { work, bodyWeight, leftOut } = readGroup(group, input, logs, library);
  const pauses = input.pauses ?? [];
  const history: GroupRank["history"] = [];
  let held: { level: number; why: Counted[] } | null = null;
  let highest: GroupRank["highest"] = null;
  let last: Day | null = null;
  /** Days with a result for this muscle */
  const days = new Set<Day>();
  /** The first day after the latest long break. What was lifted before it no longer lifts the current rank. */
  let since: Day = "";

  const note = (day: Day, logId: string | null) => {
    if (!held) return;
    const rank = rankOf(held.level);
    if (history.at(-1)?.label !== rank.label) history.push({ day, label: rank.label, level: rank.level, up: !history.length || rank.level > history.at(-1)!.level, logId });
    if (!highest || rank.level > highest.level) highest = { ...rank, day };
  };
  const rest = (to: Day) => {
    if (!held || !last) return;
    const before = held;
    for (const { day, loss } of lossOver(last, to, pauses)) {
      held = { ...before, level: Math.max(0, before.level - loss) };
      since = to;
      // On the day it was lost, so the history reads the same whenever it is worked out.
      note(day, null);
    }
  };

  for (const [index, item] of work.entries()) {
    rest(item.day);
    last = item.day;
    if (item.main) days.add(item.day);
    if (days.size < RULES.sessions) continue;
    // Only a new result can raise a rank, and never by more than two results counted at their most. This skips most of the work.
    if (held && !item.results.some((one) => one.level + (RULES.mostAbove * 2) / 3 >= held!.level)) continue;
    // The first rank may use older workouts, so someone who trains rarely gets one too.
    const now = bestThree(held ? recent(work, index + 1, item.day, since) : work.slice(0, index + 1).flatMap((one) => one.results));
    if (now && (!held || now.level >= held.level)) held = now;
    note(item.day, item.logId);
  }
  rest(input.today);

  const result = held as { level: number; why: Counted[] } | null;
  const upper = result && nextLevel(result.level);
  return {
    group,
    current: result && { ...rankOf(result.level), progress: progressIn(result.level), next: upper === null ? null : rankOf(upper).label },
    highest,
    sure: result && SURE[Math.min(...result.why.map((item) => SURE.indexOf(item.sure)))]!,
    sessions: days.size,
    missing: { workouts: Math.max(0, RULES.sessions - days.size), bodyWeight },
    why: result?.why ?? [],
    leftOut,
    nextStep: nextStep(group, input, work, result?.level ?? null, since, library),
    history,
  };
}

/** Advice to take it easy, which another exercise must not talk over. */
const EASY = new Set(["return", "recovery", "check"]);
/** An exercise this far below the rank doesn't lift it any time soon. */
const FAR_BELOW = 1;

/**
 * One true next step. The numbers always come from the workout advice (`progression.ts`), so the two never disagree.
 * This only chooses the exercise and says which division it leads towards, or why more of the same won't.
 */
function nextStep(group: MuscleGroup, input: RankInput, work: readonly Work[], level: number | null, since: Day, library: ReadonlyMap<string, RankExercise>): NextStep {
  if (input.resting) return { kind: "rest" };
  if (level === null) return { kind: "log" };
  const target = nextLevel(level);
  if (target === null) return { kind: "top" };
  const minor = input.age !== null && input.age < 18;
  const kg = weightOn(input.weights, input.today);
  /** The latest result of each exercise */
  const latest = new Map<string, Counted>();
  for (const item of recent(work, work.length, input.today, since)) if (!item.helper) latest.set(item.exerciseId, item);

  const main = (id: string) => { const exercise = library.get(id); return exercise && RATINGS[id]?.of[group] && groupsOf(exercise.primary).has(group) && !input.unsafe?.has(id) ? exercise : null; };
  const asked = (input.advice ?? []).flatMap((advice) => { const exercise = main(advice.exerciseId); return exercise ? [{ ...advice, name: exercise.name, now: latest.get(advice.exerciseId) }] : []; });
  type Asked = (typeof asked)[number];
  const first = asked[0];
  if (!first || kg === null) return { kind: "log" };

  /** Stops at Gold I, so it can't lead to what comes after it */
  const stops = (id: string) => RATINGS[id]!.sure === "low" && target > RULES.lowSureMost;
  const loadOf = (id: string) => { const rating = RATINGS[id]!; return rating.steps ? 0 : (rating.load ?? 0); };
  const heavier = ({ now, sets, exerciseId }: Asked) => Boolean(now && sets.some((set) => ((set.loadKg ?? 0) - (now.loadKg ?? 0)) * Math.sign(loadOf(exerciseId)) > 1e-9));
  const steady = (item: Asked): NextStep => (minor && heavier(item) ? { kind: "form" } : { kind: "steady", exerciseId: item.exerciseId, name: item.name, reason: item.reason });
  if (EASY.has(first.kind)) return steady(first);

  /** Whether a little more of this can show more at all */
  const counts = ({ now, kind }: Asked) => {
    if (!now) return false;
    const more = kind === "load" ? { amount: now.amount, loadKg: Math.max(0, (now.loadKg ?? 0) + 2.5 * Math.sign(loadOf(now.exerciseId))) } : { amount: now.amount + (now.timed ? 5 : 1), loadKg: now.loadKg };
    return (setLevel(now.exerciseId, group, more, now.timed, kg, input.sex) ?? 0) > (setLevel(now.exerciseId, group, now, now.timed, kg, input.sex) ?? 0) + 1e-9;
  };
  const more = asked.filter((item) => (item.kind === "reps" || item.kind === "load") && !stops(item.exerciseId) && counts(item));
  const allowed = minor ? more.filter((item) => !heavier(item)) : more;
  const chosen = allowed.find((item) => item.now!.level >= level - FAR_BELOW) ?? allowed[0];
  if (chosen) {
    const { exerciseId, name, now } = chosen;
    // The advice may already talk about the next weight.
    const reason = minor ? (now!.timed ? "Hold a little longer next time, if your form stays good." : "Aim for one more good rep next time, with the same weight or less.") : chosen.reason;
    return { kind: "more", exerciseId, name, reason, towards: now!.level >= level - FAR_BELOW ? rankOf(target).label : null };
  }
  const bodyOnly = (exercise: RankExercise) => !minor || exercise.loadType === "bodyweight";
  for (const { offer } of asked) {
    const exercise = offer && main(offer.exerciseId);
    if (exercise && bodyOnly(exercise) && !stops(exercise.id)) return { kind: "harder", exerciseId: exercise.id, name: exercise.name };
  }
  if (more.length) return { kind: "form" };

  const useful = asked.find((item) => !stops(item.exerciseId));
  const capped = !useful;
  const spent = asked.find((item) => item.now && !stops(item.exerciseId) && (item.kind === "reps" || item.kind === "load"));
  if (useful && !spent) return steady(useful);
  const fits = [...library.values()].filter((exercise) => !latest.has(exercise.id) && main(exercise.id) && RATINGS[exercise.id]!.sure !== "low" && (input.reachable?.has(exercise.id) ?? true) && bodyOnly(exercise));
  const other = capped
    ? fits.sort((a, b) => SURE.indexOf(RATINGS[b.id]!.sure) - SURE.indexOf(RATINGS[a.id]!.sure) || (b.staple ?? 0) - (a.staple ?? 0) || (a.id < b.id ? -1 : 1))[0]
    : fits.find((exercise) => exercise.easierId === spent!.exerciseId);
  return { kind: "other", why: capped ? "machines" : "reps", from: (spent ?? first).name, exerciseId: other?.id ?? null, name: other?.name ?? null };
}

export function calculateRanks(input: RankInput): Ranks {
  const library = new Map(input.exercises.map((exercise) => [exercise.id, exercise]));
  const logs = input.logs.filter((log) => log.day <= input.today).sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.id < b.id ? -1 : 1)).map((log): Weighed => ({ ...log, kg: weightOn(input.weights, log.day) }));
  const groups = Object.fromEntries(MUSCLE_GROUPS.map((group) => [group, rankGroup(group, input, logs, library)])) as Ranks["groups"];
  const notes: Ranks["notes"] = [];
  if (!input.sex) notes.push("sex");
  if (input.age !== null && input.age < 18) notes.push("under18");
  return { version: RANKS_VERSION, groups, notes };
}

/** Why an exercise doesn't count, in words that follow "because". */
export const notRatedReason = (exerciseId: string) => NOT_RATED[exerciseId] ?? "we can't compare an exercise you added yourself";
