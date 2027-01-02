import type { LoadType, Pattern } from "@/features/exercises/catalog";
import { addDays, type Day } from "@/lib/days";
import { toShown, unitName, type Units } from "@/lib/units";
import { easeTo, easierStep, harderBy, harderStep, isHelp, lifting, towards, unlogged, type Rack, type Unlogged } from "./load";
import { keptSafe, spareAfter, lastLike } from "./safeguard";
import { counts } from "./typos";
import type { Numbers, Suggestion, SuggestionKind } from "./types";

/**
 * Works out what to do next time from what was done before. Pure, so the same logs always give the same numbers.
 * Reps go up first. At the top of the range on every set, with clean reps left, the load goes up by the smallest step.
 * One hard workout changes nothing; two in a row make the next one easier.
 */

type DoneSet = Numbers & { inReserve: number | null; doubt?: string | null; confirmed?: boolean };
/** One workout's sets of one exercise, with the target it had then. */
export type Past = { day: Day; /** home or gym */ place?: string; targetSets: number; /** Before a swap shortened it */ plannedSets?: number | null; low: number; high: number; inReserve: number; sets: DoneSet[] };
export type Target = { sets: number; low: number; high: number; inReserve: number };
export type Situation = {
  exercise: { name: string; loadType: LoadType; timed: boolean; perSide: boolean; pattern?: Pattern } & Unlogged;
  /** Newest first */
  history: Past[];
  /** Where the next workout is. Weights differ from place to place, so each place goes on from its own last time. */
  place?: string;
  target: Target;
  owned: readonly number[]; units: Units; least?: number; most?: number;
  bodyKg: number | null;
  today: Day;
  /** The last day anything was trained */
  lastTrained: Day | null;
  /** Every day something was trained in the last months. Shows whether the person was away or only did other things. */
  trained?: readonly Day[];
};
/** `ready` means the load can't change any further, so another version of the exercise is the next step. */
export type Advice = Suggestion & { ready: "harder" | "easier" | null };

/** Plans ask for this many reps in reserve only in a recovery week. */
export const RECOVERY_RESERVE = 4;
/** Days without this exercise, and how much is kept. */
const BREAKS = [[70, 0.7], [35, 0.8], [21, 0.9]] as const;
export const BREAK_DAYS = BREAKS.map(([days]) => days);
/** Between two workouts with something the person only does now and then, this much more than usual is no break. */
const USUAL_GAP = 1.25;
/** Part of the estimated ability that is asked for after something hard. */
const MARGIN = 0.95;
/** Reps can go this far past the range while waiting for a step that is otherwise too big. */
const PAST_RANGE = 1.5;
/** With more days between two times it is never a habit. */
const RARE_DAYS = 42;
/** Numbers for one range still hold this long while the plan also asks for another. */
const SAME_RANGE_DAYS = 20;
/** After this much training since a break, newer work says more than the last time before it. */
const BACK_DAYS = 42;
/** Bands stretch more or less, so a bigger step on the label can be softened. Anything above this can't. */
const MOST_BAND_STEP = 2;

const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const clamp = (value: number, least: number, most: number) => Math.min(Math.max(value, least), Math.max(least, most));
const isRecovery = (past: Pick<Past, "inReserve">) => past.inReserve >= RECOVERY_RESERVE;
const join = (list: (string | number)[]) => (list.length < 2 ? `${list[0]}` : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);
const gapText = (days: number) => { const weeks = Math.round(days / 7); return weeks < 9 ? `${weeks} weeks` : `${Math.round(days / 30)} months`; };

/** The load that at least half the sets were done with, or a harder one. A light warm-up set or one heavy try doesn't decide. */
function workingLoad(sets: DoneSet[], help: boolean) {
  const sorted = sets.map((set) => set.loadKg).sort((a, b) => harderBy(b, a, help));
  return sorted[Math.ceil(sorted.length / 2) - 1] ?? null;
}

type Read = { past: Past; load: number | null; amounts: number[]; full: boolean; mixed: boolean; min: number; spent: boolean; fresh: boolean; planned: number };
function read(past: Past, target: Target, help: boolean): Read | null {
  const used = past.sets.filter(counts);
  if (!used.length) return null;
  const load = workingLoad(used, help);
  const working = used.filter((set) => harderBy(set.loadKg, load, help) >= 0);
  const amounts = working.map((set) => set.amount);
  const planned = Math.max(past.plannedSets ?? 0, past.targetSets);
  return {
    past, load, amounts, planned, min: Math.min(...amounts), spent: working.some((set) => set.inReserve === 0), fresh: (working.findLast((set) => set.inReserve !== null)?.inReserve ?? 0) > 2, mixed: working.length < used.length || working.some((set) => set.loadKg !== load),
    // One set, or half the exercise before a swap, says little, so it can't move anything up. Older logs don't say how many were planned.
    full: working.length >= planned && working.length >= Math.min(2, target.sets) && working.length > target.sets / 2,
  };
}
const total = ({ amounts }: Read) => amounts.reduce((sum, amount) => sum + amount, 0);
/** Nothing left, or too few reps when a lighter load was possible, unless it was still better than the time before. Someone who stopped early with plenty left isn't struggling. */
function struggled(now: Read, before: Read | undefined, lighter: boolean) {
  if (!now.spent && (now.min >= now.past.low || !lighter || now.fresh)) return false;
  return !(before && before.load === now.load && before.amounts.length <= now.amounts.length && total(now) > total(before));
}

/** Whether nothing at all was trained for three weeks somewhere between two days. */
function wasAway(from: Day, to: Day, { trained, lastTrained }: Pick<Situation, "trained" | "lastTrained">) {
  const days = [from, ...(trained ?? (lastTrained ? [lastTrained] : [])).filter((day) => day > from && day < to), to].sort();
  return days.some((day, index) => index > 0 && daysBetween(days[index - 1]!, day) >= BREAKS.at(-1)![0]);
}
/** The last day this exercise counted, and how many days usually pass between two times. Breaks are no habit. */
function rhythm(history: readonly Past[], situation: Situation) {
  const days = [...new Set(history.filter((past) => past.sets.some(counts)).map((past) => past.day))];
  const gaps = days.slice(1).filter((day, index) => !wasAway(day, days[index]!, situation)).map((day) => daysBetween(day, days[days.indexOf(day) - 1]!)).sort((a, b) => a - b);
  return { last: days[0], usual: gaps.length > 1 ? gaps[Math.floor((gaps.length - 1) / 2)]! : 0 };
}

type Pause = { start: Day; end: Day; days: number };
/** Each time without an exercise from one of its days until another. */
function pauses(history: readonly Past[], from: Day, to: Day): Pause[] {
  const days = [...new Set([from, ...history.filter((past) => past.sets.some(counts) && past.day > from && past.day < to).map((past) => past.day), to])].sort();
  return days.slice(1).map((end, index) => ({ start: days[index]!, end, days: daysBetween(days[index]!, end) }));
}

/** About the most someone could lift once, by the set that says least. */
const strength = ({ sets }: Past, more: number) => Math.min(...sets.filter(counts).map(({ amount, loadKg }) => ((loadKg ?? 0) + more) * (30 + amount)));
/** The workouts to go on from: those in the same place once there are any. Without a load, the place makes no difference. */
function inPlace({ exercise, history, place, owned, bodyKg }: Situation) {
  if (!place || exercise.loadType === "bodyweight") return { used: history, elsewhere: false };
  const here = history.filter((past) => past.place === place);
  const fits = (past: Past) => past.sets.some(counts);
  if (!here.some(fits)) return { used: history, elsewhere: true };
  // Light weights don't show what someone could do, but heavier ones do. Newer work that was clearly more counts here too, if there is anything heavier here.
  const other = history.filter((past) => past.place !== place);
  const [mine, theirs] = [here, other].map((list) => list.find((past) => fits(past) && !isRecovery(past)));
  const heavier = mine && (!owned.length || Math.max(...owned) > Math.max(...mine.sets.filter(counts).map((set) => set.loadKg ?? 0)));
  const more = heavier && exercise.loadType === "weight" && !exercise.timed && theirs && theirs.day > mine.day && strength(theirs, unlogged(exercise, bodyKg)) > strength(mine, unlogged(exercise, bodyKg)) * 1.1;
  return more ? { used: other, elsewhere: true } : { used: here, elsewhere: false };
}

/** A plan can ask for the same exercise at two ranges, such as heavy on one day and lighter on another. Each goes on from its own last time. */
function inRange(history: Past[], { target, today }: Situation) {
  const same = history.filter((past) => past.low === target.low && past.high === target.high);
  const last = same.find((past) => past.sets.some(counts) && !isRecovery(past));
  return last && same.length < history.length && daysBetween(last.day, today) <= SAME_RANGE_DAYS ? { used: same, until: addDays(last.day, SAME_RANGE_DAYS + 1) } : { used: history, until: undefined };
}

/** What to do next time. The rules decide, and a last check that knows nothing about them keeps every answer safe. */
export const suggest = (situation: Situation): Advice => keptSafe(decide(situation), situation);

function decide(situation: Situation): Advice {
  const { exercise, target, owned, units, least, most, bodyKg, today } = situation;
  const { used: there, elsewhere } = inPlace(situation);
  const { used: history } = inRange(there, situation);
  const help = isHelp(exercise);
  const rack: Rack = { owned, units, help, least, most };
  const { low, high } = target;
  const reads = history.flatMap((past) => { const one = read(past, target, help); return one ? [one] : []; });
  const normal = reads.filter(({ past }) => !isRecovery(past));
  const now = normal[0] ?? reads[0];

  const unit = exercise.timed ? "seconds" : "reps";
  const kg = (value: number) => `${toShown(value, units)}\u00a0${unitName(units)}${help ? " of help" : ""}`;
  const give = (kind: SuggestionKind, reason: string, amounts: number[], loadKg: number | null, ready: Advice["ready"] = null): Advice => ({
    kind, reason, ready, sets: Array.from({ length: target.sets }, (_, index) => ({ amount: amounts[index] ?? amounts.at(-1) ?? low, loadKg })),
  });

  if (!now) {
    const waiting = history.some((past) => past.sets.length);
    if (waiting) return give("check", "Last time's numbers look mistyped. Check them first.", [low], null);
    if (exercise.loadType === "bodyweight") return give("first", `First time. Aim for ${low} good ${unit}.`, [low], null);
    const start = owned.length ? (help ? Math.max(...owned) : Math.min(...owned)) : null;
    if (exercise.timed) return give("first", `First time. Aim for ${low} seconds and stop before your form slips.`, [low], start);
    const choose = help ? "Start with plenty of help" : exercise.loadType === "band" ? "Start with a light band" : "Start light";
    return give("first", `First time. ${choose}, and stop with ${Math.max(2, target.inReserve)} good reps left.`, [low], start);
  }

  const { load, amounts, min } = now;
  /** The load itself, or the closest one in this place that isn't harder. Undefined when everything here is harder. */
  const have = load === null || !owned.length || owned.some((item) => toShown(item, units) === toShown(load, units)) ? load : owned.filter((item) => harderBy(item, load, help) <= 0).sort((a, b) => harderBy(b, a, help))[0];
  const lifted = lifting(exercise, bodyKg);
  const bar = exercise.bar ?? 0;
  /** What was lifted last time, as if it had been done with only a share of the load. */
  const cut = (share: number) => (help ? lifted(load!) * share : lifted((load! + bar) * share - bar));
  /** Reps that leaves with another load. Time doesn't stretch that far, so holds only get a little longer. */
  const possible = (kg: number, share: number) => { const reps = Math.floor((cut(share) * (30 + min)) / Math.max(0.5, lifted(kg)) - 30 + 1e-6); return exercise.timed ? Math.min(reps, Math.ceil(min * 1.1)) : reps; };
  if (have === undefined) {
    const start = owned.toSorted((a, b) => harderBy(a, b, help))[0]!;
    const most = Math.ceil(low / 2);
    const harder = lifted(start) / Math.max(0.5, lifted(load!));
    const tooHeavy = exercise.loadType === "band" && !help ? harder > MOST_BAND_STEP : exercise.timed ? harder > 1.5 : possible(start, MARGIN) < 3;
    // No number would be right, so none is given.
    if (tooHeavy) return { kind: "first", sets: [], ready: "easier", reason: help ? "There isn't enough help here for this one yet. Swap it for today." : "Everything you have here is too heavy for this one. Swap it for today." };
    return give("first", exercise.timed ? "Everything you have here is harder. Stop before your form slips." : `Everything you have here is harder. Stop with ${Math.max(2, target.inReserve)} good reps left.`, [exercise.timed ? most : clamp(possible(start, MARGIN), Math.min(3, most), most)], start);
  }
  const level = amounts.every((amount) => amount === amounts[0]);
  const did = level
    ? `You did ${amounts[0]}${exercise.timed ? " seconds" : ""}${amounts.length > 1 ? " on every set" : ""}`
    : `You did ${amounts.length > 3 ? `${min} to ${Math.max(...amounts)}` : join(amounts)}${exercise.timed ? " seconds" : ""}`;
  const same = amounts.map((amount) => clamp(amount, 1, Math.max(high, min)));
  const fewer = (share: number) => amounts.map((amount) => Math.max(1, Math.min(high, amount - 1, Math.round(amount * share))));
  /** A load on which no more than this is lifted. Less help or weight each time, until there is none lighter. */
  const easedTo = (goal: number) => (load === null ? null : easeTo(load, load + (lifted(load) - goal) * (help ? 1 : -1), rack));
  const eased = (share: number) => (load === null ? null : easedTo(cut(share)));
  const canEase = eased(0.9) !== null;
  /** A lighter load on which `wanted` reps ask for only `share` of what the person could do. Fewer reps if there is none light enough. */
  const fit = (wanted: number, share: number, most = share) => {
    const loadKg = load === null ? null : easedTo(Math.min(cut(most), (cut(share) * (30 + min)) / (30 + wanted)));
    return loadKg === null ? null : { loadKg, amount: clamp(wanted, 1, Math.max(possible(loadKg, share), Math.min(...fewer(0.7)))) };
  };

  // A long break comes before everything else: what was done back then no longer says what fits today.
  // Training it in another place counts too.
  const { last, usual } = rhythm(situation.history, situation);
  const away = daysBetween(last!, today);
  const isHabit = ({ start, end, days }: Pause) => usual <= RARE_DAYS && days <= usual * USUAL_GAP && !wasAway(start, end, situation);
  /** The longest break between two days, and how much to keep after it. The usual time between two workouts is no break, however long. */
  const breakIn = (from: Day, to: Day) => {
    const pause = pauses(situation.history, from, to).filter((one) => !isHabit(one)).reduce<Pause | undefined>((most, one) => (most && most.days >= one.days ? most : one), undefined);
    const kept = pause && BREAKS.find(([days]) => pause.days >= days)?.[1];
    return kept ? { ...pause, kept } : undefined;
  };
  // Other work since, such as at home or in a recovery week, doesn't bring back what was done here before the break.
  const pause = breakIn(now.past.day, today);
  if (pause) {
    const { kept } = pause;
    const lighter = fit(clamp(min, low, high), kept);
    const why = pause.end === today ? `It's been ${gapText(pause.days)}` : `You had ${gapText(pause.days)} off`;
    const again = lastStart(kept);
    // No more reps than the newest workout shows are possible with that load.
    const start = again && Math.min(again.min, high, load === null ? high : possible(again.load!, 1));
    if (again && start && (load === null ? start > Math.min(...fewer(kept)) : start >= low && have === load && lighter && harderBy(again.load, lighter.loadKg, help) >= 0)) return give("return", `${why}. Start ${load === null ? "" : `with ${kg(again.load!)}, `}as last time.`, [start], again.load);
    if (lighter) return give("return", `${why}, so start with ${kg(lighter.loadKg)}.${help ? "" : " It comes back quickly."}`, [lighter.amount], lighter.loadKg);
    return give("return", `${why}, so do fewer ${unit} at first. That's normal.`, fewer(kept), have);
  }
  if (isRecovery(target)) {
    const lighter = fit(clamp(min - 2, low, high), 0.9);
    return give("recovery", lighter ? `Recovery week: lighter on purpose, so you come back fresh.` : `Recovery week: fewer ${unit} on purpose, so you come back fresh.`, lighter ? [lighter.amount] : fewer(0.7), lighter?.loadKg ?? have);
  }
  if (history.find((past) => past.sets.length)!.sets.some((set) => !counts(set) && set.amount > 0)) return give("check", "One of last time's numbers needs checking, so nothing changes yet.", same, have);
  // This range wasn't done since the break yet. The first time back stays under both the newer work and the last time before it.
  const before = there.find((one) => one.low === low && one.high === high && one.sets.some(counts) && !isRecovery(one));
  const off = before && before !== now.past ? breakIn(before.day, today) : undefined;
  if (before && off && off.end < today && daysBetween(off.end, today) < BACK_DAYS) {
    const old = read(before, target, help)!;
    const why = `First time at ${low} to ${high} since your break`;
    const goal = load === null || old.load === null ? null : Math.min((cut(MARGIN) * (30 + min)) / (30 + clamp(min, low, high)), lifted(old.load), cut(1));
    const start = goal === null ? null : lifted(load!) <= goal && have === load ? load : easedTo(goal);
    if (start !== null) return give("return", `${why}, so use ${kg(start)}.`, [clamp(possible(start, 1), 1, clamp(min, low, high))], start);
    return give("return", `${why}, so take it easy.`, fewer(0.9), have);
  }
  if (load !== null && have !== load) return give("less", `${kg(have!)} is the closest you have here, so the ${unit} change.`, [clamp(possible(have!, MARGIN), 1, high)], have);
  if (!normal.length) return give("repeat", "Same numbers as last time. They go up after a normal week.", same, load);

  // After weeks without it, or weeks of doing it only somewhere else, nothing goes up before it was done again.
  const lately = rhythm(there, situation);
  const awayHere = daysBetween(lately.last!, today);
  /** Nothing left in the newest workout here, at any range. An easy recovery workout after it doesn't change that. */
  const done = there.filter((one) => one.sets.some(counts));
  const tired = [done[0], done.find((one) => !isRecovery(one))].some((one) => one?.sets.some((set) => counts(set) && set.inReserve === 0));
  const held = away >= BREAKS.at(-1)![0] || (awayHere > away && awayHere >= BREAKS.at(-1)![0] && awayHere > lately.usual * USUAL_GAP);

  // The plan may now ask for shorter or longer sets than last time.
  const { past } = now;
  if (load !== null && (past.low !== low || past.high !== high)) {
    if (min < low && (low > past.low || min >= past.low)) {
      const lighter = fit(low, MARGIN, 1);
      return !lighter ? give("repeat", `Sets are ${low} to ${high} ${unit} now. Build up with the same ${help ? "help" : "weight"}.`, same, load) : give("less", `Sets are ${low} to ${high} ${unit} now, so start with ${kg(lighter.loadKg)}.`, [lighter.amount], lighter.loadKg);
    }
    const goal = now.spent || tired || held || elsewhere || min < past.low ? null : harderStep(load, rack);
    if (goal !== null && lifted(goal) * (30 + high) <= lifted(load) * (30 + min) && now.full) return give("load", `Sets are ${low} to ${high} ${unit} now, so go up to ${kg(goal)}.`, [clamp(low + 1, low, high)], goal);
  }

  // Two hard workouts in a row with the same load.
  const hard = struggled(now, normal[1], canEase);
  const again = hard && normal[1] && normal[1].load === load && struggled(normal[1], normal[2], canEase);
  /** Below the range twice without anything lighter to use: an easier version fits better. */
  const below = !canEase && min < low && normal[1] !== undefined && normal[1].load === load && normal[1].min < low ? "easier" : null;
  if (again) {
    if (min < past.low || min - 2 < low) {
      const lighter = fit(clamp(Math.floor(((30 + min) * MARGIN) / 0.9 - 30), low, high - 1), MARGIN, 0.9);
      if (lighter) return give("less", `Two hard workouts in a row, so use ${kg(lighter.loadKg)} for now.`, [lighter.amount], lighter.loadKg);
      return give("less", `Two hard workouts in a row, so do fewer ${unit} this time.`, [Math.max(1, Math.min(min - 1, Math.max(Math.ceil(low / 2), low - 1)))], load, below);
    }
    return give("less", `Nothing left two workouts in a row, so stop at ${min - 2} this time.`, [min - 2], load);
  }
  // A set with nothing left is no reason to add anything, also when it was better than the time before.
  if (hard || now.spent) return give("repeat", now.spent ? `You had nothing left last time, so do the same again.` : `Last time was hard. Do the same again before anything changes.`, same, load);
  if (now.mixed) return give("repeat", load === null ? `${did}. Do the same again.` : `Your sets used different weights. Use ${kg(load)} for all of them.`, [Math.min(min, high)], load);
  if (!now.full) return give("repeat", amounts.length < now.planned ? `You did ${amounts.length} of ${now.planned} sets, so the numbers stay the same.` : `Do all ${target.sets} sets like this before the numbers go up.`, same, load);

  if (tired) return give("repeat", "You had nothing left last time, so nothing goes up yet.", same, load);

  // The first time here, it starts from the other place.
  if (elsewhere) {
    const goal = help || held || load === null || exercise.timed ? null : harderStep(load, rack);
    if (goal !== null && min >= high && lifted(goal) * (30 + low) <= cut(0.9) * (30 + min)) return give("load", `Going by the other place, try ${kg(goal)} here.`, [low], goal);
    return give("repeat", situation.history.some((one) => one.place === situation.place) ? "You did more in the other place, so start as you did there." : "First time here, so start as you did in the other place.", same.map((amount) => Math.min(amount, high)), load);
  }
  if (held) return give("repeat", `It's been ${away >= BREAKS.at(-1)![0] ? gapText(away) : `${gapText(awayHere)} here`}, so start with the same numbers.`, same, load);

  // On the way back from a break: halfway to where it was each time, which is quicker than starting over.
  const gap = normal.slice(0, 6).findIndex((one, index) => { const older = normal[index + 1]; return older && daysBetween(older.past.day, one.past.day) >= BREAKS.at(-1)![0]; });
  const old = gap >= 0 ? normal[gap + 1]! : undefined;
  if (old && min >= low && !normal.slice(0, gap + 1).some((one, index) => struggled(one, normal[index + 1], canEase))) {
    if (load !== null && old.load !== null && harderBy(old.load, load, help) > 0) {
      const halfway = load + (old.load - load) / 2;
      // Reps that should be possible there, with the clean reps that were left. Never more than before the break with that load.
      const spare = Math.min(...past.sets.filter(counts).map((set) => spareAfter(set, past)));
      const reps = (to: number) => Math.min(Math.max(min, low), high, Math.floor((lifted(load) * (30 + min + spare)) / lifted(to) - 30 + 1e-6), harderBy(old.load, to, help) > 0 ? high : old.min);
      let step = towards(load, help ? halfway : Math.min(halfway, (load + bar) * 1.15 - bar), rack);
      if (step === load) step = harderStep(load, rack) ?? load;
      while (harderBy(step, load, help) > 0 && (harderBy(step, old.load, help) > 0 || reps(step) < low)) step = easierStep(step, rack) ?? load;
      if (harderBy(step, load, help) > 0) return give("return", `That went well, so go back up to ${kg(step)}.`, [reps(step)], step);
    }
  }

  if (amounts.every((amount) => amount >= high)) {
    const step = load === null ? null : harderStep(load, rack);
    const change = load !== null && step !== null ? ratio(load, step) : null;
    const isBand = exercise.loadType === "band" && !help;
    const roof = Math.max(high + 1, Math.round(high * PAST_RANGE));
    // The new load must still allow about the lowest reps of the range with the same effort.
    const needed = change === null ? null : isBand && change > 1.2 ? (change <= MOST_BAND_STEP ? roof : null) : exercise.timed ? (change <= 1.25 ? high : null) : Math.max(high, Math.ceil(change * (30 + low - 1) - 30));
    if (step !== null && change !== null && needed !== null && needed <= roof) {
      if (min >= needed) {
        const start = clamp(Math.floor((30 + min) / change - 30), low, high - 2);
        const by = Math.abs(toShown(step, units) - toShown(load!, units));
        const how = isBand && change > 1.2 ? `. Try ${kg(step)} with some slack in the band` : help ? `, so use ${Math.round(by * 100) / 100}\u00a0${unitName(units)} less help` : owned.length ? `, so move up to ${kg(step)}` : `, so add ${Math.round(by * 100) / 100}\u00a0${unitName(units)}`;
        return give("load", `${did}${how}.`, [exercise.timed || isBand ? low : start], step);
      }
      return give("reps", `${did}. Get to ${needed}, then move to ${kg(step)}.`, up(amounts, needed, exercise.timed), load);
    }
    const twice = normal[1] && normal[1].load === load && normal[1].full && !normal[1].spent && normal[1].min >= high;
    const ready = twice ? "harder" : null;
    if (min >= roof) return give("repeat", exercise.timed ? `${did}. That's plenty, so tense harder.` : `${did}. That's plenty, so lower more slowly.`, [roof], load, ready);
    return give("reps", `${did}, so aim for ${Math.min(roof, min + (exercise.timed ? 5 : 1))}.`, up(amounts, roof, exercise.timed), load, ready);
  }
  const next = up(amounts, high, exercise.timed);
  if (min < low) return give("reps", `${did}. Build up to ${low} first.`, next, load, below);
  return give("reps", amounts.length > 3 && !level ? `${did}. Add ${exercise.timed ? 5 : 1} to the lowest sets.` : `${did}. Aim for ${next.every((amount) => amount === next[0]) ? next[0] : join(next)}.`, next, load);

  /** The last start after a break, if the person had been eased then and it went well. It is light enough after a break no longer than that one. */
  function lastStart(kept: number) {
    const starts = normal.flatMap((one, index) => { const older = normal[index + 1]; const share = older && breakIn(older.past.day, one.past.day)?.kept; return share ? [{ one, older, share }] : []; });
    const first = starts[0]?.one;
    if (!first || first.past.low !== low || first.past.high !== high || harderBy(first.load, load, help) > 0) return undefined;
    // Not if anything since then went badly, here or in another place. Fewer reps in a recovery workout are on purpose.
    if (situation.history.some((past) => past.day > first.past.day && past.sets.some((set) => counts(set) && (set.inReserve === 0 || (set.amount < past.low && !isRecovery(past)))))) return undefined;
    for (const { one, older, share } of starts) {
      if (one.load !== first.load || one.spent || one.mixed || one.min < low) return undefined;
      // The same start again after the next break counts too, as long as it began with an eased one.
      if (share > kept) return undefined;
      if (load === null ? one.min < older.min : harderBy(older.load, one.load, help) > 0) return first;
    }
    // The eased one may be too long ago to be read. Three that went well say the same.
    return starts.length >= 3 ? first : undefined;
  }
  /** How many times harder the new load is, counting the part of the body that moves too. */
  function ratio(from: number, to: number) {
    return lifted(to) / Math.max(0.5, lifted(from));
  }
}

/** One more on the lowest sets. Sets that were already ahead stay where they are. */
function up(amounts: number[], top: number, timed: boolean) {
  const goal = Math.min(...amounts) + (timed ? 5 : 1);
  return amounts.map((amount) => Math.min(top, Math.max(amount, goal)));
}

/** The same exercise as it should start if the phone is opened without a connection after a long break. */
export function suggestLater(situation: Situation): { from: Day; next: Suggestion }[] {
  const { last, usual } = rhythm(situation.history, situation);
  if (!last) return [];
  // Something done only now and then is eased once the person stops training altogether, or once it is overdue.
  const starts = [...BREAK_DAYS.map((days) => addDays(last, days)), ...(usual > 0 ? [addDays(situation.lastTrained ?? last, Math.min(...BREAK_DAYS)), addDays(last, Math.floor(usual * USUAL_GAP) + 1)] : [])];
  const { used } = inPlace(situation);
  const here = rhythm(used, situation);
  if (here.last && here.last !== last) starts.push(addDays(here.last, Math.min(...BREAK_DAYS)), addDays(here.last, Math.floor(here.usual * USUAL_GAP) + 1));
  const { until } = inRange(used, situation);
  if (until) starts.push(until);
  // The last check goes by newer work too once the last workout like this one is three weeks ago.
  const like = lastLike(situation);
  if (like) starts.push(addDays(like.day, Math.min(...BREAK_DAYS)));
  // Newer work takes over some weeks after a break.
  const days = [...new Set(situation.history.filter((past) => past.sets.some(counts)).map((past) => past.day))];
  starts.push(...days.filter((day, index) => days[index + 1] && daysBetween(days[index + 1]!, day) >= Math.min(...BREAK_DAYS)).map((day) => addDays(day, BACK_DAYS)));
  return [...new Set(starts)].filter((day) => day > situation.today).sort().map((from) => ({ from, next: plain(suggest({ ...situation, today: from })) }));
}
/** Without the part only the server needs. */
export const plain = ({ kind, sets, reason }: Advice): Suggestion => ({ kind, sets, reason });
