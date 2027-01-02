import { describe, expect, it } from "vitest";
import { suggest, suggestLater, type Past, type Situation } from "@/features/progress/progression";
import { unloggedOf } from "@/features/progress/unlogged";
import { RATINGS } from "@/features/ranks/config";
import { addDays } from "@/lib/days";
import { randomFrom } from "./random";

const TODAY = "2030-03-01";
const ago = (days: number) => addDays(TODAY, -days);
type Row = { days?: number; reps: number[]; kg?: number | null | (number | null)[]; left?: number | null; sets?: number; low?: number; high?: number; reserve?: number };
const past = ({ days = 7, reps, kg = null, left = null, sets, low = 8, high = 12, reserve = 2 }: Row): Past => ({
  day: ago(days), targetSets: sets ?? reps.length, low, high, inReserve: reserve,
  sets: reps.map((amount, index) => ({ amount, loadKg: Array.isArray(kg) ? kg[index]! : kg, inReserve: index === reps.length - 1 ? left : null })),
});
const curl: Situation["exercise"] = { name: "Dumbbell curl", loadType: "weight", timed: false, perSide: false, pattern: "elbow_flexion" };
const pushUp: Situation["exercise"] = { name: "Push-up", loadType: "bodyweight", timed: false, perSide: false, pattern: "horizontal_push" };
const pull: Situation["exercise"] = { name: "Machine-assisted pull-up", loadType: "assist", timed: false, perSide: false, pattern: "vertical_pull" };
const row: Situation["exercise"] = { name: "Band row", loadType: "band", timed: false, perSide: false, pattern: "horizontal_pull" };
const plank: Situation["exercise"] = { name: "Plank", loadType: "bodyweight", timed: true, perSide: false, pattern: "core_brace" };
const ask = (exercise: Situation["exercise"], rows: Row[], change: Partial<Situation> = {}) => suggest({
  exercise, history: rows.map(past), target: { sets: 3, low: rows[0]?.low ?? 8, high: rows[0]?.high ?? 12, inReserve: 2 }, owned: [], units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: ago(3), ...change,
});
const w12 = [12, 12, 12];
const numbers = (advice: ReturnType<typeof suggest>) => advice.sets.map(({ amount, loadKg }) => (loadKg === null ? `${amount}` : `${loadKg}x${amount}`)).join(" ");

describe("raising reps, then load", () => {
  it("adds one rep to the lowest sets while inside the range", () => {
    expect(numbers(ask(curl, [{ reps: [8, 8, 8], kg: 20 }]))).toBe("20x9 20x9 20x9");
    expect(numbers(ask(curl, [{ reps: [12, 11, 9], kg: 20 }]))).toBe("20x12 20x11 20x10");
    expect(ask(curl, [{ reps: [12, 11, 9], kg: 20 }]).reason).toBe("You did 12, 11 and 9. Aim for 12, 11 and 10.");
  });
  it("adds the smallest step at the top of the range on every set", () => {
    const advice = ask(curl, [{ reps: [12, 12, 12], kg: 20, left: 2 }]);
    expect(advice).toMatchObject({ kind: "load", ready: null, reason: "You did 12 on every set, so add 2.5\u00a0kg." });
    expect(advice.sets[0]).toEqual({ amount: 8, loadKg: 22.5 });
  });
  it("says the step in the person's own units", () => {
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 22.68 }], { units: "IMPERIAL" })).toMatchObject({ kind: "load", reason: "You did 12 on every set, so add 5\u00a0lb." });
  });
  it("does not add weight when nothing was left", () => {
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 20, left: 0 }])).toMatchObject({ kind: "repeat", sets: [{ amount: 12, loadKg: 20 }, {}, {}] });
  });
  it("waits for extra reps when the person's next weight is far heavier", () => {
    const owned = [10, 12.5, 20];
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 10 }], { owned })).toMatchObject({ kind: "reps", reason: "You did 12 on every set. Get to 17, then move to 12.5\u00a0kg." });
    expect(ask(curl, [{ reps: [17, 17, 17], kg: 10 }], { owned })).toMatchObject({ kind: "load", sets: [{ loadKg: 12.5 }, {}, {}] });
  });
  it("never jumps to a weight that is far too heavy", () => {
    for (let reps = 12; reps < 40; reps++) expect(ask(curl, [{ reps: [reps, reps, reps], kg: 12.5 }, { reps: [reps, reps, reps], kg: 12.5 }], { owned: [12.5, 20] }).sets[0]!.loadKg).toBe(12.5);
  });
  it("uses the same rule for one-sided work and timed holds", () => {
    expect(numbers(ask({ ...curl, perSide: true }, [{ reps: [10, 10, 10], kg: 20 }]))).toBe("20x11 20x11 20x11");
    expect(numbers(ask(plank, [{ reps: [30, 25, 20], low: 20, high: 40 }]))).toBe("30 25 25");
  });
  it("takes help away instead of adding weight", () => {
    const advice = ask(pull, [{ reps: [12, 12, 12], kg: 30 }]);
    expect(advice).toMatchObject({ kind: "load", reason: "You did 12 on every set, so use 2.5\u00a0kg less help." });
    expect(advice.sets[0]!.loadKg).toBe(27.5);
    // A band that helps works the same way round.
    expect(ask({ ...row, name: "Band-assisted pull-up" }, [{ reps: [16, 16, 16], kg: 25 }], { owned: [15, 25] }).sets[0]!.loadKg).toBe(15);
  });
  it("moves to the next band only after plenty of reps, and never to one over twice as strong", () => {
    const owned = [5, 15, 25];
    expect(ask(row, [{ reps: [12, 12, 12], kg: 15 }], { owned }).sets[0]!.loadKg).toBe(15);
    expect(ask(row, [{ reps: [18, 18, 18], kg: 15 }], { owned }).sets[0]).toEqual({ loadKg: 25, amount: 8 });
    expect(ask(row, [{ reps: [18, 18, 18], kg: 5 }], { owned }).sets[0]!.loadKg).toBe(5);
  });
  it("is ready for a harder version only after doing it twice with no load to add", () => {
    const top = { reps: [12, 12, 12] };
    expect(ask(pushUp, [top])).toMatchObject({ ready: null, kind: "reps" });
    expect(ask(pushUp, [top, top])).toMatchObject({ ready: "harder" });
    expect(ask(row, [{ ...top, kg: 25 }, { ...top, kg: 25 }], { owned: [25] })).toMatchObject({ ready: "harder" });
    expect(ask(curl, [{ ...top, kg: 20 }, { ...top, kg: 20 }])).toMatchObject({ ready: null, kind: "load" });
    expect(ask(pushUp, [top, { ...top, left: 0 }])).toMatchObject({ ready: null });
  });
  it("stops adding reps somewhere sensible", () => {
    const advice = ask(pushUp, [{ reps: [30, 30, 30] }, { reps: [30, 30, 30] }]);
    expect(advice.sets[0]!.amount).toBe(18);
  });
});

describe("hard workouts", () => {
  const hard = { reps: [8, 6, 5], kg: 60 };
  it("changes nothing after one, and goes lighter after two", () => {
    expect(ask(curl, [hard, { reps: [9, 9, 9], kg: 60 }])).toMatchObject({ kind: "repeat", sets: [{ loadKg: 60 }, {}, {}] });
    const advice = ask(curl, [hard, hard]);
    expect(advice).toMatchObject({ kind: "less" });
    expect(advice.sets[0]!.loadKg).toBeLessThanOrEqual(54);
    expect(advice.sets[0]!.loadKg).toBeGreaterThanOrEqual(50);
  });
  it("does not count a hard workout that was still better than the one before", () => {
    expect(ask(curl, [{ reps: [8, 7, 7], kg: 60 }, hard])).toMatchObject({ kind: "reps" });
  });
  it("leaves reps in reserve after two workouts with nothing left", () => {
    expect(ask(curl, [{ reps: [11, 11, 11], kg: 60, left: 0 }, { reps: [11, 11, 11], kg: 60, left: 0 }])).toMatchObject({ kind: "less", sets: [{ amount: 9, loadKg: 60 }, {}, {}] });
  });
  it("gives more help when that is what the load is", () => {
    expect(ask(pull, [{ ...hard, kg: 20 }, { ...hard, kg: 20 }]).sets[0]!.loadKg).toBeGreaterThan(20);
  });
  it("offers an easier version when there is nothing lighter, without spiralling down", () => {
    const few = { reps: [4, 4, 4] };
    expect(ask(pushUp, [few, few])).toMatchObject({ ready: "easier", kind: "reps", sets: [{ amount: 5 }, {}, {}] });
    expect(ask(pushUp, [{ ...few, left: 0 }, { ...few, left: 0 }]).sets[0]!.amount).toBe(3);
  });
});

describe("weeks that are not normal", () => {
  const before = { reps: [10, 10, 10], kg: 50, days: 10 };
  it("is lighter in a recovery week and carries on from before it", () => {
    const easy = ask(curl, [before], { target: { sets: 2, low: 8, high: 12, inReserve: 4 } });
    expect(easy.kind).toBe("recovery");
    expect(easy.sets).toEqual([{ amount: 8, loadKg: 45 }, { amount: 8, loadKg: 45 }]);
    expect(numbers(ask(curl, [{ reps: [8, 8], kg: 45, days: 3, reserve: 4 }, before]))).toBe("50x11 50x11 50x11");
    expect(ask(pushUp, [{ reps: [12, 12, 12] }], { target: { sets: 2, low: 8, high: 12, inReserve: 4 } }).sets[0]!.amount).toBe(8);
  });
  it("keeps the numbers after a shortened workout", () => {
    expect(ask(curl, [{ reps: [12], kg: 50, sets: 3 }])).toMatchObject({ kind: "repeat", reason: "You did 1 of 3 sets, so the numbers stay the same." });
    // One set before swapping away is not enough to go up.
    expect(ask(curl, [{ reps: [12], kg: 50, sets: 1 }]).kind).toBe("repeat");
  });
  it("starts lighter the longer the break was", () => {
    const after = (days: number) => ask(curl, [{ ...before, days }], { lastTrained: ago(days) }).sets[0]!.loadKg!;
    expect([14, 20, 21, 35, 70].map(after)).toEqual([50, 50, 45, 40, 35]);
    expect(ask(curl, [{ ...before, days: 35 }], { lastTrained: ago(35) }).reason).toBe("It's been 5 weeks, so start with 40\u00a0kg. It comes back quickly.");
    expect(ask(pushUp, [{ reps: [10, 10, 10], days: 35 }], { lastTrained: ago(35) }).sets[0]!.amount).toBe(8);
  });
  it("eases every exercise after a break, also once another one was trained again", () => {
    for (const lastTrained of [ago(1), ago(36)]) expect(ask(curl, [{ reps: [12, 12, 12], kg: 60, days: 36 }], { lastTrained }).sets[0]).toEqual({ amount: 12, loadKg: 47.5 });
  });
  it("leaves an exercise alone that is only done every few weeks anyway", () => {
    const rare = [28, 56, 84].map((days) => ({ ...before, days }));
    const trained = Array.from({ length: 40 }, (_, index) => ago(1 + index * 4));
    expect(ask(curl, rare, { trained })).toMatchObject({ kind: "repeat", reason: "It's been 4 weeks, so start with the same numbers.", sets: [{ loadKg: before.kg }, {}, {}] });
    expect(ask(curl, rare, { trained: trained.slice(8) }).kind).toBe("return");
    expect(ask(curl, [36, 72, 108].map((days) => ({ ...before, days })), { trained }).kind).toBe("repeat");
    expect(ask(curl, [72, 144, 216].map((days) => ({ ...before, days })), { trained: Array.from({ length: 80 }, (_, index) => ago(1 + index * 4)) }).kind).toBe("return");
    expect(ask(curl, [{ ...before, days: 60 }, { ...before, days: 88 }, { ...before, days: 116 }], { trained }).kind).toBe("return");
  });
  it("never takes full breaks for a habit", () => {
    for (const gap of [72, 36, 28]) for (const trained of [undefined, [ago(1)], [1, gap, gap * 2, gap * 3].map(ago)]) {
      const advice = ask(curl, [1, 2, 3].map((time) => ({ reps: [12, 12, 12], kg: 60, days: time * gap })), { lastTrained: ago(1), ...(trained && { trained }) });
      expect(advice.kind).toBe("return");
      expect(advice.sets[0]!.loadKg).toBeLessThan(60);
    }
  });
  it("climbs back quicker than it was first built", () => {
    expect(ask(curl, [{ reps: [10, 10, 10], kg: 40, days: 3 }, { ...before, days: 40 }])).toMatchObject({ kind: "return", sets: [{ amount: 9, loadKg: 42.5 }, {}, {}] });
    // Never more than was done before, and not before the reps show it.
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 16, days: 3 }, { reps: [8, 8, 8], kg: 20, days: 40 }], { owned: [16, 20] })).toMatchObject({ kind: "reps", sets: [{ amount: 13, loadKg: 16 }, {}, {}] });
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 57.5, days: 3 }, { reps: [9, 9, 9], kg: 60, days: 40 }]).sets[0]).toEqual({ amount: 9, loadKg: 60 });
    expect(ask(curl, [{ reps: [10, 9, 6], kg: 40, days: 3 }, { ...before, days: 40 }]).kind).toBe("repeat");
  });
  it("knows what the phone should say if it stays offline", () => {
    const later = suggestLater({ exercise: curl, history: [past(before)], target: { sets: 3, low: 8, high: 12, inReserve: 2 }, owned: [], units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: TODAY });
    expect(later.map(({ from, next }) => [from, next.sets[0]!.loadKg])).toEqual([[ago(-11), 45], [ago(-25), 40], [ago(-60), 35]]);
  });
  it("adapts when the plan asks for other reps", () => {
    const target = { sets: 3, low: 4, high: 6, inReserve: 2 };
    expect(ask(curl, [{ reps: [10, 10, 10], kg: 60 }], { target })).toMatchObject({ kind: "load", sets: [{ loadKg: 62.5 }, {}, {}] });
    expect(ask(curl, [{ reps: [5, 5, 5], kg: 60, low: 4, high: 6 }], { target: { sets: 3, low: 8, high: 12, inReserve: 2 } })).toMatchObject({ kind: "less", sets: [{ loadKg: 52.5 }, {}, {}] });
  });
});

describe("sets that say little", () => {
  it("starts an unknown exercise light and never names a weight it can't know", () => {
    expect(ask(curl, [], { target: { sets: 2, low: 8, high: 12, inReserve: 3 } })).toMatchObject({ kind: "first", sets: [{ amount: 8, loadKg: null }, {}] });
    expect(ask(row, [], { target: { sets: 2, low: 8, high: 12, inReserve: 3 }, owned: [25, 5] }).sets[0]!.loadKg).toBe(5);
    expect(ask({ ...row, name: "Band-assisted pull-up" }, [], { owned: [25, 5] }).sets[0]!.loadKg).toBe(25);
  });
  it("leaves numbers in doubt out", () => {
    const doubtful = past({ reps: [10, 10, 10], kg: [60, 60, 600] });
    doubtful.sets[2]!.doubt = "load";
    const at = (history: Past[]) => suggest({ exercise: curl, history, target: { sets: 3, low: 8, high: 12, inReserve: 2 }, owned: [], units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: ago(3) });
    expect(at([doubtful])).toMatchObject({ kind: "check", sets: [{ loadKg: 60 }, {}, {}] });
    doubtful.sets[2]!.confirmed = true;
    expect(at([doubtful]).kind).not.toBe("check");
  });
  it("is not led by a warm-up set or by sets with different weights", () => {
    expect(ask(curl, [{ reps: [12, 12, 12, 12], kg: [20, 60, 60, 60], sets: 3 }])).toMatchObject({ sets: [{ loadKg: 60 }, {}, {}] });
    expect(ask(curl, [{ reps: [12, 10, 8], kg: [40, 50, 60] }])).toMatchObject({ kind: "repeat", sets: [{ loadKg: 50 }, {}, {}] });
  });
  it("does not ask for more than a full backpack or less than an empty bar", () => {
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 20 }], { most: 20 }).sets[0]!.loadKg).toBe(20);
    expect(ask(curl, [{ reps: [5, 5, 5], kg: 20 }, { reps: [5, 5, 5], kg: 20 }], { least: 20 }).sets[0]!.loadKg).toBe(20);
  });
});

describe("after a set with nothing left", () => {
  it("never adds weight, even when it was better than the time before", () => {
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 60, left: 0 }, { reps: [11, 11, 11], kg: 60 }]).sets[0]).toEqual({ amount: 12, loadKg: 60 });
    expect(ask(curl, [{ reps: [10, 10, 10], kg: 50, days: 2, left: 0 }, { reps: [9, 9, 9], kg: 50, days: 4 }, { reps: [12, 12, 12], kg: 60, days: 40 }]).sets[0]).toEqual({ amount: 10, loadKg: 50 });
  });
});

describe("exercises where the body moves too", () => {
  const squat: Situation["exercise"] = { ...curl, name: "Goblet squat", pattern: "squat" };
  it("goes light enough for the whole range, and doesn't keep going down", () => {
    const less = ask(squat, [{ reps: [6, 6, 6], kg: 40 }, { reps: [6, 6, 6], kg: 40 }], { bodyKg: 95 });
    expect(less).toMatchObject({ kind: "less", sets: [{ amount: 8 }, {}, {}] });
    expect(less.sets[0]!.loadKg).toBeLessThan(35);
    expect(less.sets[0]!.loadKg).toBeGreaterThan(25);
  });
  it("doesn't call it a struggle when someone stopped early with plenty left", () => {
    const easy = { reps: [6, 6, 6], kg: 40, left: 4 };
    expect(ask(squat, [easy, easy])).toMatchObject({ kind: "reps", sets: [{ amount: 7, loadKg: 40 }, {}, {}] });
  });
});

describe("what the person has in this place", () => {
  it("uses the closest weight that isn't heavier, and adjusts the reps", () => {
    expect(ask(curl, [{ reps: [9, 9, 9], kg: 40 }], { owned: [5, 10] }).sets[0]).toEqual({ amount: 12, loadKg: 10 });
    expect(ask(curl, [{ reps: [9, 9, 9], kg: 22.5 }], { owned: [10, 20, 30] }).sets[0]!.loadKg).toBe(20);
  });
  it("starts carefully when everything there is heavier", () => {
    const advice = ask(row, [{ reps: [9, 9, 9], kg: 10 }], { owned: [18] });
    expect(advice).toMatchObject({ kind: "first", sets: [{ loadKg: 18 }, {}, {}] });
    expect(advice.reason).not.toContain("First time");
    expect(advice.sets[0]!.amount).toBeLessThan(8);
  });
  it("gives no number when everything there is too heavy, and asks to swap", () => {
    for (const [kg, owned] of [[10, 24], [4, 16]] as const) expect(ask(curl, [{ reps: [10, 10, 10], kg }], { owned: [owned] })).toMatchObject({ kind: "first", sets: [], ready: "easier", reason: "Everything you have here is too heavy for this one. Swap it for today." });
    expect(ask(pull, [{ reps: [8, 8, 8], kg: 50 }], { owned: [10] }).sets).toEqual([]);
  });
  it("lets a light bar and a very full backpack move the other way", () => {
    expect(ask(curl, [{ reps: [15, 15, 15], kg: 15 }], { least: 20 }).sets[0]!.loadKg).toBe(16);
    expect(ask(curl, [{ reps: [5, 5, 5], kg: 15 }, { reps: [5, 5, 5], kg: 15 }], { least: 20 }).sets[0]!.loadKg).toBeLessThan(15);
    expect(ask(curl, [{ reps: [12, 12, 12], kg: 25, days: 80 }], { most: 20, lastTrained: ago(80) }).sets[0]!.loadKg).toBeLessThanOrEqual(17.5);
  });
});

it("doesn't take the sets before a swap for the whole exercise", () => {
  const cut = { ...past({ reps: [12, 12], kg: 60 }), targetSets: 2, plannedSets: 4 };
  expect(suggest({ exercise: curl, history: [cut], target: { sets: 4, low: 8, high: 12, inReserve: 2 }, owned: [], units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: ago(3) })).toMatchObject({ kind: "repeat", sets: [{ loadKg: 60 }, {}, {}, {}] });
});

describe("one exercise at two ranges", () => {
  it("goes on from the last time at the same range, and loses nothing on the way", () => {
    const at = (kg: number, reps: number, low: number, high: number, days: number): Row => ({ reps: [reps, reps, reps], kg, low, high, days });
    const rows = [at(80, 8, 8, 12, 3), at(100, 5, 4, 6, 6)];
    const target = (low: number, high: number) => ({ target: { sets: 3, low, high, inReserve: 2 } });
    expect(ask(curl, rows, target(4, 6)).sets[0]).toEqual({ amount: 6, loadKg: 100 });
    expect(ask(curl, rows, target(8, 12)).sets[0]).toEqual({ amount: 9, loadKg: 80 });
    // Long ago it says little, so the newest one is used.
    expect(ask(curl, [rows[0]!, at(80, 8, 8, 12, 17), at(80, 8, 8, 12, 33), at(100, 5, 4, 6, 50)], target(4, 6)).sets[0]!.loadKg).toBe(82.5);
  });
});

describe("a break that other work hides", () => {
  const heavy = { low: 5, high: 8 };
  const light = { target: { sets: 3, low: 8, high: 12, inReserve: 2 } };
  const w = [12, 12, 12];
  it("starts lighter at a range that wasn't done since the break", () => {
    for (const days of [24, 34, 36]) for (const back of [{ reps: [8, 8, 8], kg: 62.5, days: 1, ...heavy }, { reps: [4, 4, 4], kg: 62.5, days: 1, left: 0, ...heavy }]) {
      const advice = ask(curl, [back, { reps: w, kg: 60, days }, { reps: [8, 8, 8], kg: 70, days: days + 3, ...heavy }], light);
      expect(advice.kind).toBe("return");
      expect(advice.sets[0]!.loadKg).toBeLessThan(60);
    }
  });
  it("starts lighter at the gym when only home was done since", () => {
    const history = [{ ...past({ reps: w, kg: 54, days: 1 }), place: "home" }, { ...past({ reps: w, kg: 60, days: 26 }), place: "gym" }];
    expect(ask(curl, [], { ...light, history, place: "gym" })).toMatchObject({ kind: "return", reason: "You had 4 weeks off, so start with 52.5\u00a0kg. It comes back quickly." });
  });
  it("starts lighter when the first week back was a recovery week", () => {
    expect(ask(curl, [{ reps: [8, 8], kg: 50, days: 3, reserve: 4 }, { reps: w, kg: 60, days: 30 }], light).sets[0]!.loadKg).toBeLessThan(60);
  });
  it("goes by newer work once the last time at this range is three weeks ago", () => {
    const steady = [1, 8, 15].map((days) => ({ reps: [6, 6, 6], kg: 80, days, ...heavy }));
    const advice = ask(curl, [...steady, { reps: w, kg: 50, days: 22 }], light);
    expect(advice.sets[0]!.loadKg).toBeGreaterThan(60);
    expect(advice.sets[0]!.loadKg).toBeLessThan(80);
  });
  it("adds nothing after a workout with nothing left, also at another range", () => {
    // A recovery workout in between doesn't change that.
    for (const easy of [[], [{ reps: [8, 8], kg: 50, days: 0, reserve: 4, ...heavy }]]) expect(ask(curl, [...easy, { reps: [4, 4, 4], kg: 70, days: 1, left: 0, ...heavy }, { reps: w, kg: 60, days: 5 }], light)).toMatchObject({ kind: "repeat", reason: "You had nothing left last time, so nothing goes up yet.", sets: [{ amount: 12, loadKg: 60 }, {}, {}] });
  });
});

describe("break after break", () => {
  /** Does what is suggested, a few workouts at a time with weeks in between. */
  function year(exercise: Situation["exercise"], start: Row, times: number, gap: number) {
    const starts: string[] = [];
    let history: Past[] = [past({ ...start, days: 0 })];
    for (let index = 1; index < 24; index++) {
      const day = addDays(history[0]!.day, index % times ? 3 : gap);
      const advice = suggest({ exercise, history, target: { sets: 3, low: 8, high: 12, inReserve: 2 }, owned: [], units: "METRIC", bodyKg: 70, today: day, lastTrained: history[0]!.day });
      if (index % times === 0) starts.push(numbers(advice).split(" ")[0]!);
      history = [{ day, targetSets: 3, low: 8, high: 12, inReserve: 2, sets: advice.sets.map((set) => ({ ...set, inReserve: null })) }, ...history].slice(0, 8);
    }
    return starts;
  }
  it("doesn't ease again what went well after the last break", () => {
    expect(new Set(year(curl, { reps: [8, 8, 8], kg: 60 }, 1, 35))).toEqual(new Set(["47.5x8"]));
    const three = year(curl, { reps: [8, 8, 8], kg: 60 }, 3, 36).map(Number.parseFloat);
    expect(Math.min(...three)).toBe(three[0]);
    expect(new Set(year(pushUp, { reps: [10, 10, 10] }, 1, 35))).toEqual(new Set(["8"]));
  });
  it("still eases after a longer break, or when it didn't go well", () => {
    const first = [{ reps: [10, 10, 10], kg: 47.5, days: 35 }, { reps: w12, kg: 60, days: 70 }];
    expect(ask(curl, first).sets[0]!.loadKg).toBe(47.5);
    expect(ask(curl, [{ ...first[0]!, days: 72 }, { ...first[1]!, days: 107 }]).sets[0]!.loadKg).toBeLessThan(40);
    expect(ask(curl, [{ ...first[0]!, left: 0 }, first[1]!]).sets[0]!.loadKg).toBeLessThan(40);
  });
});

describe("failures after a good start", () => {
  const help: Situation["exercise"] = { ...curl, name: "Machine-assisted pull-up", loadType: "assist", pattern: "vertical_pull" };
  const row = (days: number, kg: number, amount: number, left?: number): Row => ({ reps: [amount, amount, amount], kg, days, ...(left !== undefined && { left }) });
  it("doesn't start as last time again after failing since", () => {
    for (const left of [0, undefined]) {
      const two = [row(36, 47.5, 4, left), row(39, 47.5, 5, left)];
      for (const days of [42, 50]) {
        const advice = ask(curl, [...two, row(days, 47.5, 10), row(days + 36, 60, 12)]);
        expect(advice.kind).toBe("return");
        expect(advice.sets).toEqual(ask(curl, [...two, row(days, 47.5, 10)]).sets);
        expect(advice.sets[0]!.loadKg).toBeLessThan(40);
      }
      const failed = [row(36, 42.5, 4, left), row(39, 42.5, 5, left)];
      expect(ask(help, [...failed, row(50, 42.5, 10), row(86, 30, 10)]).sets[0]!.loadKg).toBeGreaterThan(42.5);
    }
  });
  it("counts a failure in the other place or in a recovery workout too", () => {
    const gym = [row(39, 47.5, 10), row(75, 60, 12)].map((one) => ({ ...past(one), place: "gym" }));
    const failures: Past[] = [{ ...past(row(36, 47.5, 4, 0)), place: "home" }, { ...past({ ...row(36, 45, 4, 0), reserve: 4 }), place: "gym" }];
    expect(ask(curl, [], { history: gym, place: "gym" }).sets[0]!.loadKg).toBe(47.5);
    for (const failed of failures) {
      const advice = ask(curl, [], { history: [failed, ...gym], place: "gym" });
      expect(advice.kind).toBe("return");
      expect(advice.sets[0]!.loadKg).toBeLessThan(40);
    }
  });
  it("never asks for more than the newest workout shows", () => {
    expect(ask(curl, [row(36, 50, 8, 0), row(39, 47.5, 12), row(75, 60, 12)]).sets[0]!.loadKg).toBeLessThan(47.5);
    expect(ask(curl, [row(36, 50, 8), row(39, 47.5, 12), row(75, 60, 12)]).sets[0]).toEqual({ amount: 10, loadKg: 47.5 });
  });
});

describe("lifting more than the number that is logged", () => {
  const plates: Situation["exercise"] = { ...curl, name: "T-bar row", pattern: "horizontal_pull", bar: 10 };
  const belt: Situation["exercise"] = { ...curl, name: "Weighted pull-up", pattern: "vertical_pull", body: 1 };
  const bag: Situation["exercise"] = { ...curl, name: "Backpack push-up", pattern: "horizontal_push", body: 0.64 };
  const all = { least: 0 };
  const row = (kg: number, amount: number, days = 3, left?: number): Row => ({ reps: [amount, amount, amount], kg, days, ...(left !== undefined && { left }) });
  it("uses the numbers of the ranks, and only where part of the weight isn't typed", () => {
    const ids = Object.keys(RATINGS).filter((id) => unloggedOf({ exerciseId: id, name: id, loadType: "weight" }));
    expect(ids.sort()).toEqual(["backpack-push-up", "landmine-press", "t-bar-row", "weighted-pull-up"]);
    expect(ids.map((exerciseId) => unloggedOf({ exerciseId, name: exerciseId, loadType: "weight" }))).toEqual([{ body: 0.64 }, { bar: 10 }, { bar: 10 }, { body: 1 }]);
  });
  it("adds the first weight to an empty bar, belt or bag, and goes on from there", () => {
    for (const exercise of [plates, belt, bag]) for (const units of ["METRIC", "IMPERIAL"] as const) {
      let kg = 0;
      for (let step = 0; step < 6; step++) {
        const advice = ask(exercise, [row(kg, 12)], { ...all, units });
        expect(advice.kind, `${exercise.name} from ${kg}`).toBe("load");
        expect(advice.sets[0]!.loadKg).toBeGreaterThan(kg);
        expect(advice.sets[0]!.loadKg! - kg).toBeLessThan(2.6);
        kg = advice.sets[0]!.loadKg!;
      }
      expect(ask(exercise, [row(0, 9)], all).sets[0]).toEqual({ amount: 10, loadKg: 0 });
    }
  });
  it("counts the bar when it gets lighter, down to an empty bar and never below", () => {
    // 15 kg is lifted with 5 kg of plates, so 80% of it is 2 kg of plates.
    expect(ask(plates, [row(5, 12, 40)], all).sets[0]).toEqual({ amount: 12, loadKg: 2 });
    expect(ask(plates, [row(1, 12, 40)], all).sets[0]!.loadKg).toBe(0);
    expect(ask(plates, [row(1, 6, 3, 0), row(1, 6, 6, 0)], all).sets[0]!.loadKg).toBe(0);
    for (const days of [3, 22, 40, 80]) {
      const advice = ask(plates, [row(0, 6, days, 0), row(0, 6, days + 3, 0)], all);
      expect(advice.sets[0]!.loadKg).toBe(0);
      expect(advice.sets[0]!.amount).toBeLessThan(6);
    }
  });
  it("goes back up after a break, and up from work in the other place", () => {
    expect(ask(plates, [row(0, 12), row(5, 12, 40)], all)).toMatchObject({ kind: "return", sets: [{ loadKg: 1 }, {}, {}] });
    const places = [{ ...past(row(0, 9, 3)), place: "home" }, { ...past(row(0, 9, 6)), place: "gym" }];
    expect(ask(plates, [], { ...all, history: places, place: "gym" }).sets[0]).toEqual({ amount: 10, loadKg: 0 });
  });
});

describe("one exercise in two places", () => {
  const at = (place: string, row: Row): Past => ({ ...past(row), place });
  const inPlace = (place: string, history: Past[], change: Partial<Situation> = {}) => suggest({ exercise: curl, history, place, target: { sets: 3, low: 8, high: 12, inReserve: 2 }, owned: place === "home" ? [5, 10] : [], units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: ago(3), ...change });
  const both = [at("home", { reps: [12, 12, 12], kg: 10, days: 3 }), at("gym", { reps: [9, 9, 9], kg: 40, days: 7 }), at("home", { reps: [11, 11, 11], kg: 10, days: 10 }), at("gym", { reps: [8, 8, 8], kg: 40, days: 14 })];
  it("goes on from the last time in the same place", () => {
    expect(inPlace("gym", both).sets[0]).toEqual({ amount: 10, loadKg: 40 });
    expect(inPlace("home", both).sets[0]).toEqual({ amount: 13, loadKg: 10 });
  });
  it("counts training in either place when it looks for a break", () => {
    const gym = at("gym", { reps: [9, 9, 9], kg: 40, days: 30 });
    expect(inPlace("gym", [3, 16].map((days) => at("home", { reps: [12, 12, 12], kg: 10, days })).concat(gym))).toMatchObject({ kind: "repeat", reason: "It's been 4 weeks here, so start with the same numbers.", sets: [{ amount: 9, loadKg: 40 }, {}, {}] });
    expect(inPlace("gym", [at("home", { reps: [12, 12, 12], kg: 10, days: 25 }), gym])).toMatchObject({ kind: "return", sets: [{ loadKg: 35 }, {}, {}] });
  });
  it("starts carefully somewhere new, from what was done in the other place", () => {
    const home = (reps: number) => [at("home", { reps: [reps, reps, reps], kg: 10 })];
    expect(inPlace("gym", home(12))).toMatchObject({ kind: "repeat", sets: [{ amount: 12, loadKg: 10 }, {}, {}] });
    expect(inPlace("gym", home(20))).toMatchObject({ kind: "load", sets: [{ amount: 8, loadKg: 11 }, {}, {}] });
    expect(inPlace("home", [at("gym", { reps: [9, 9, 9], kg: 40 })]).sets[0]).toEqual({ amount: 12, loadKg: 10 });
    expect(inPlace("gym", [at("home", { reps: [12, 12, 12], kg: 10, left: 0 })]).sets[0]!.loadKg).toBe(10);
  });
  it("follows when the other place clearly shows more, and never the other way round", () => {
    const more = [at("home", { reps: [10, 10, 10], kg: 10, days: 3 }), at("gym", { reps: [10, 10, 10], kg: 6, days: 7 })];
    expect(inPlace("gym", more)).toMatchObject({ kind: "repeat", reason: "You did more in the other place, so start as you did there.", sets: [{ amount: 10, loadKg: 10 }, {}, {}] });
    // With nothing heavier here there is nothing to follow, so reps go on.
    expect(inPlace("home", [at("gym", { reps: [9, 9, 9], kg: 40, days: 3 }), at("home", { reps: [13, 13, 13], kg: 10, days: 7 })]).sets[0]).toEqual({ amount: 14, loadKg: 10 });
    // It didn't work out here, so here decides again.
    expect(inPlace("gym", [at("gym", { reps: [6, 6, 6], kg: 10, days: 2, left: 0 }), ...more]).sets[0]).toEqual({ amount: 6, loadKg: 10 });
    expect(inPlace("gym", [at("home", { reps: [10, 10, 10], kg: 10, days: 3, reserve: 4 }), more[1]!]).sets[0]!.loadKg).toBe(6);
  });
  it("keeps the numbers from here when newer work elsewhere was only light", () => {
    const days = [...[3, 20, 40].map((ago) => at("home", { reps: [15, 15, 15], kg: 3, days: ago })), at("gym", { reps: [10, 10, 10], kg: 22, days: 60 })];
    expect(inPlace("gym", days, { owned: [19, 22, 25] }).sets[0]).toEqual({ amount: 10, loadKg: 22 });
  });
  it("counts a recovery week here as having been here", () => {
    const rest = [at("gym", { reps: [8, 8], kg: 35, days: 14, reserve: 4 }), at("gym", { reps: [9, 9, 9], kg: 40, days: 28 })];
    expect(inPlace("gym", [at("home", { reps: [12, 12, 12], kg: 10, days: 3 }), ...rest]).sets[0]).toEqual({ amount: 10, loadKg: 40 });
  });
  it("makes no difference without weights", () => {
    const pushUps = [at("home", { reps: [11, 11, 11], days: 3 }), at("gym", { reps: [8, 8, 8], days: 6 })];
    expect(inPlace("gym", pushUps, { exercise: pushUp, owned: [] }).sets[0]!.amount).toBe(12);
  });
});

describe("any history at all", { timeout: 30_000 }, () => {
  const random = randomFrom(7);
  const between = (a: number, b: number) => a + Math.floor(random() * (b - a + 1));
  const RANGES = [[8, 12], [4, 6], [5, 8], [15, 25], [10, 15]] as const;
  const size = ({ loadKg, amount }: { loadKg: number | null; amount: number }) => loadKg! * (1 + amount / 30);
  function anyone() {
    const owned = random() < 0.5 ? [] : Array.from({ length: between(1, 5) }, () => between(1, 30));
    // Sometimes the last workouts were in another place, with other weights.
    const pick = () => (owned.length && random() < 0.8 ? owned[between(0, owned.length - 1)]! : between(1, 100));
    const base = pick();
    let days = 0;
    const history = Array.from({ length: between(1, 6) }, () => {
      days += random() < 0.15 ? between(21, 90) : between(2, 7);
      const [low, high] = RANGES[between(0, 4)]!;
      const load = random() < 0.7 ? base : pick();
      const middle = between(2, high + 8);
      return { day: ago(days), place: random() < 0.7 ? "gym" : "home", targetSets: 3, low, high, inReserve: random() < 0.1 ? 4 : 2, sets: Array.from({ length: between(1, 3) }, () => ({ amount: Math.max(1, middle + between(-1, 1)), loadKg: load, inReserve: random() < 0.3 ? 0 : random() < 0.5 ? 2 : null })) };
    });
    const [low, high] = RANGES[between(0, 4)]!;
    const situation: Situation = { exercise: { ...curl, pattern: "horizontal_push" }, history, ...(random() < 0.5 && { place: "gym" }), target: { sets: 3, low, high, inReserve: random() < 0.15 ? 4 : 2 }, owned, units: "METRIC", bodyKg: 70, today: TODAY, lastTrained: random() < 0.5 ? history[0]!.day : ago(1) };
    // Which earlier workout counts depends on the place and the range, so any of these may.
    const same = (items: typeof history) => items.filter((item) => item.low === low && item.high === high);
    const lists = [history, ...["gym", "home"].map((place) => history.filter((item) => item.place === place))];
    const lasts = [...lists, ...lists.map(same)].flatMap((items) => items.find((item) => item.inReserve < 4) ?? items[0] ?? []);
    return { situation, lasts, newest: history[0]!.day, advice: suggest(situation), owned };
  }
  it("never suggests a weight the person doesn't have, and always whole reps", () => {
    for (let run = 0; run < 10_000; run++) {
      const { situation, advice, owned } = anyone();
      for (const { next } of [{ next: advice }, ...suggestLater(situation)]) for (const { loadKg, amount } of next.sets) {
        if (owned.length && !owned.includes(loadKg!)) throw new Error(`${loadKg} of ${owned}: ${JSON.stringify(situation)}`);
        if (!Number.isInteger(amount) || amount < 1) throw new Error(JSON.stringify(situation));
      }
      if (advice.reason.length > 72) throw new Error(advice.reason);
    }
  });
  it("asks for clearly less than someone's best after a break, a hard spell or in a recovery week", () => {
    const seen = new Map<string, number>();
    for (let run = 0; run < 10_000; run++) {
      const { situation, lasts, newest, advice } = anyone();
      const best = Math.max(...lasts.flatMap((last) => last.sets.map(size)));
      if (!advice.sets.length) continue;
      const ask = Math.max(...advice.sets.map(size));
      const gap = newest <= ago(21);
      const light = gap ? "break" : situation.target.inReserve === 4 ? "recovery" : advice.kind === "less" ? "less" : advice.kind === "repeat" ? "repeat" : null;
      if (!light || advice.kind === "first") continue;
      const fewer = lasts.some((last) => advice.sets[0]!.loadKg === last.sets[0]!.loadKg && advice.sets.every((set) => set.amount < Math.max(...last.sets.map((item) => item.amount)) || set.amount === 1));
      // The same start as after the last break is not below what was done, because that was already light.
      const limit = light === "repeat" || advice.reason.includes("as last time") ? 1.0001 : 0.97;
      // An exercise that is usually weeks apart isn't on a break.
      if (light === "break" && advice.kind !== "return") continue;
      if (ask > best * limit && !fewer) throw new Error(`${light}: ${(ask / best).toFixed(2)} ${advice.reason} ${JSON.stringify(advice.sets[0])} ${JSON.stringify(situation)}`);
      seen.set(light, (seen.get(light) ?? 0) + 1);
    }
    expect(Math.min(...["break", "recovery", "less", "repeat"].map((kind) => seen.get(kind) ?? 0))).toBeGreaterThan(200);
  });
  it("never adds weight the first time back at a range, whatever was done after the break", () => {
    let eased = 0;
    for (let run = 0; run < 10_000; run++) {
      const { situation } = anyone();
      let days = 0;
      // Two ranges in turn, a break of three to five weeks, then only the other range.
      const since = between(1, 4);
      const history = Array.from({ length: between(since + 1, 8) }, (_, index): Past => {
        days += index === since ? between(21, 36) : between(2, 6);
        const other = index < since || (index - since) % 2 === 1;
        const [low, high] = other ? [5, 8] : [8, 12];
        return { day: ago(days), place: "gym", targetSets: 3, low, high, inReserve: 2, sets: Array.from({ length: 3 }, () => ({ amount: between(low - 1, high), loadKg: other ? between(50, 80) : between(40, 60), inReserve: random() < 0.1 ? 0 : 2 })) };
      });
      const last = history[since]!;
      const advice = suggest({ ...situation, history, owned: [], target: { sets: 3, low: 8, high: 12, inReserve: 2 }, lastTrained: history[0]!.day });
      if (advice.sets.some((set) => set.loadKg! > Math.max(...last.sets.map((set) => set.loadKg!)))) throw new Error(`${advice.reason} ${JSON.stringify(history)}`);
      if (advice.kind === "return") eased++;
    }
    expect(eased).toBeGreaterThan(9000);
  });
  it("never adds weight after a set with nothing left", () => {
    for (let run = 0; run < 10_000; run++) {
      const { situation, lasts, advice } = anyone();
      if (!advice.sets.length || !lasts.every((last) => last.sets.some((set) => set.inReserve === 0))) continue;
      if (advice.sets[0]!.loadKg! > Math.max(...lasts.map((last) => last.sets[0]!.loadKg!))) throw new Error(`${advice.reason} ${JSON.stringify(situation)}`);
    }
  });
});
