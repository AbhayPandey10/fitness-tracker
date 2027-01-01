import { describe, expect, it } from "vitest";
import { effectiveTargets, type Decided } from "@/features/diet/effective";
import { floorKcal, maintenanceKcal, withEnergy, workOutTargets, type Person } from "@/features/diet/targets";
import { addDays } from "@/lib/days";
import { DAY, testPerson } from "./diet-sample";

const loser: Person = { ...testPerson, age: 30, weightKg: 75, goal: "fat_loss", physique: "average", targetWeightKg: 70 };
const gainer: Person = { ...testPerson, age: 30, weightKg: 62, goal: "muscle", physique: "average", targetWeightKg: 66 };
const decided = (from: Person, change: Partial<Decided> = {}): Decided => ({ ...workOutTargets(from), on: DAY, from, keep: false, ...change });
/** One weigh-in a day, the first on the day of the decision. */
const after = (from: Decided, ...kgs: number[]) => effectiveTargets(from, kgs.map((kg, index) => ({ day: addDays(DAY, index), kg })));
const kcalAfter = (from: Decided, ...kgs: number[]) => after(from, ...kgs).targets.kcal;

describe("targets fitted to the latest weight", () => {
  it("stay exactly as decided while nothing is wrong", () => {
    for (const person of [testPerson, loser, gainer]) {
      const row = decided(person);
      expect(after(row, person.weightKg)).toEqual({ targets: row.targets, working: row.working, notes: row.notes, reached: undefined, light: false });
      expect(effectiveTargets(row, []).targets).toEqual(row.targets);
    }
    expect(kcalAfter(decided(loser), 75, 74, 72, 71)).toBe(decided(loser).targets.kcal);
  });

  it("don't move while the weight hovers around the target weight", () => {
    for (const [person, there] of [[loser, [70.4, 70.6, 69.8, 71.4, 70, 71]], [gainer, [65.6, 65.4, 66.3, 64.6, 66, 65]]] as const) {
      const settled = there.map((_, index) => after(decided(person), person.weightKg, ...there.slice(0, index + 1)));
      expect(new Set(settled.map(({ targets }) => targets.kcal)).size).toBe(1);
      const atTarget = maintenanceKcal({ ...person, weightKg: person.targetWeightKg! });
      expect(settled[0]!.targets.kcal - atTarget).toBeGreaterThanOrEqual(0);
      expect(settled[0]!.targets.kcal - atTarget).toBeLessThan(10);
      expect(settled[0]!.working.some(({ detail }) => detail.includes("at your target weight"))).toBe(true);
    }
  });

  it("go back to the plan clearly away from the target weight", () => {
    expect(kcalAfter(decided(loser), 75, 70, 72.3)).toBe(decided(loser).targets.kcal);
    expect(kcalAfter(decided(gainer), 62, 66, 63.9)).toBe(decided(gainer).targets.kcal);
    // Not reached yet, so there is nothing to hold on to.
    expect(kcalAfter(decided(loser), 75, 71)).toBe(decided(loser).targets.kcal);
  });

  it("give the deficit back when a mistyped low weight is corrected, however much later", () => {
    const row = decided(loser);
    expect(kcalAfter(row, 75, 57, 74)).toBe(row.targets.kcal);
    expect(kcalAfter(row, 75, 70, 74.8, 74.5)).toBe(row.targets.kcal);
    expect(kcalAfter(row, 75, 57)).toBeGreaterThan(row.targets.kcal);
    expect(kcalAfter(row, 75, 74.9)).toBe(row.targets.kcal);
  });

  it("are worked out again when the weight behind them is corrected, but an accepted review keeps its number", () => {
    const wrong = decided({ ...loser, weightKg: 57 });
    expect(after(wrong, 75).targets).toEqual(workOutTargets(loser).targets);
    const review = decided(loser, { ...withEnergy(loser, 2300, "review"), keep: true });
    expect(kcalAfter(review, 76)).toBe(2300);
    expect(kcalAfter(review, 75, 74, 72)).toBe(2300);
    // Accepted while a mistyped weight said the target was reached.
    const there = { ...loser, weightKg: 70, reached: "less" } as const;
    expect(after(decided(there, { ...withEnergy(there, 2450, "review"), keep: true }), 75)).toMatchObject({ targets: { kcal: 2450 }, reached: undefined });
  });

  it("never stay below the lower limit, and say why", () => {
    const boy = { ...testPerson, age: 16 };
    const heavier = after(decided(boy), 58, 63);
    expect(heavier.targets.kcal).toBe(floorKcal({ ...boy, weightKg: 63 }));
    expect(heavier.working.find(({ label }) => label === "Your daily energy")!.detail).toContain("latest weight");
    expect(kcalAfter(decided(boy), 58, 58)).toBe(decided(boy).targets.kcal);
    const light = { ...loser, targetWeightKg: null, weightKg: 62 };
    expect(kcalAfter(decided(light), 62, 52)).toBeGreaterThanOrEqual(maintenanceKcal({ ...light, weightKg: 52 }));
  });

  it("keep someone underweight gaining, even at a target weight that is too low", () => {
    const thin: Person = { ...testPerson, age: 30, weightKg: 48, goal: "muscle", targetWeightKg: 50 };
    expect(kcalAfter(decided(thin), 48, 50)).toBe(decided(thin).targets.kcal);
  });

  const AGAIN = "Your weight is quite different from when this was set, so it's worked out again";
  const explained = (result: ReturnType<typeof after>) => result.working.some(({ detail }) => detail === AGAIN);

  it("get over a mistyped weight at setup at the next normal weigh-in", () => {
    const typed = after(decided({ ...testPerson, weightKg: 158 }), 158, 58);
    expect(typed.targets).toEqual(workOutTargets(testPerson).targets);
    expect(explained(typed)).toBe(true);
    const weight = effectiveTargets(decided({ ...testPerson, weightKg: 158 }), [{ day: DAY, kg: 158 }, { day: addDays(DAY, 1), kg: 58 }], "IMPERIAL").working.find(({ label }) => label === "Your weight");
    expect(weight!.value).toBe("128\u00a0lb");
    // Too low instead: a gain at first, then the deficit this person asked for.
    for (const wrong of [45, 57, 175]) expect(kcalAfter(decided({ ...loser, weightKg: wrong }), wrong, 75)).toBe(workOutTargets(loser).targets.kcal);
    const review = decided(loser, { ...withEnergy(loser, 2300, "review"), keep: true });
    expect(after(review, 75, 86)).toMatchObject({ targets: { kcal: 2300 } });
    expect(explained(after(review, 75, 86))).toBe(false);
  });

  it("follow a real, slow loss through 10% without jumping", () => {
    const heavy: Person = { ...loser, weightKg: 100, physique: "heavier", targetWeightKg: null };
    const weights: number[] = [];
    let last = Infinity;
    for (let kg = 100; kg > 80; kg -= 0.3) {
      weights.push(kg);
      const { kcal } = after(decided(heavy), ...weights).targets;
      expect(kcal, `${kg}`).toBeLessThanOrEqual(last);
      expect(last === Infinity ? 0 : last - kcal, `${kg}`).toBeLessThan(250);
      expect(kcal).toBeLessThan(maintenanceKcal({ ...heavy, weightKg: kg }) * 0.96);
      last = kcal;
    }
    // Hovering around the 10% line changes nothing.
    const near = [89.9, 90.2, 89.8, 90.4].map((_, index, all) => kcalAfter(decided(heavy), 100, 95, ...all.slice(0, index + 1)));
    expect(new Set(near).size).toBe(1);
  });

  it("keep the target weight reached through 10%, and give the deficit back only 3% above it", () => {
    for (const [targetWeightKg, down] of [[67, [70, 67.6, 67.4]], [67.5, [70, 67.9, 67.2]], [70, [72, 70, 68, 67]]] as const) {
      const row = decided({ ...loser, targetWeightKg });
      const there = after(row, 75, ...down);
      expect(there.reached).toBe("less");
      expect(kcalAfter(row, 75, ...down, targetWeightKg * 1.025)).toBe(there.targets.kcal);
      const back = after(row, 75, ...down, targetWeightKg * 1.035);
      expect(back.reached).toBeUndefined();
      expect(back.targets.kcal).toBeLessThan(maintenanceKcal({ ...loser, weightKg: targetWeightKg * 1.035 }) - 100);
    }
  });

  it("don't jump when weight swings near a limit for 60 days", () => {
    const tall = { ...testPerson, age: 30, heightCm: 180, goal: "fat_loss", physique: "average", targetWeightKg: null } as const;
    const cases: [string, Person, number][] = [
      ["BMI 20", { ...tall, weightKg: 68 }, 20 * 1.8 ** 2],
      ["70 kg target", { ...loser, weightKg: 76 }, 70],
      ["110 kg target", { ...tall, weightKg: 118, physique: "heavier", targetWeightKg: 110 }, 110],
      ["75 kg muscle target", { ...gainer, heightCm: 180, weightKg: 70, targetWeightKg: 75 }, 75],
    ];
    for (const [name, person, middle] of cases) for (const size of [0.6, 0.8, 1]) {
      // Two waves out of step, so the days don't repeat.
      const swings = Array.from({ length: 60 }, (_, day) => middle + size * (0.6 * Math.sin(day * 2.1) + 0.4 * Math.sin(day * 0.9)));
      const row = decided(person);
      const days = swings.map((_, index) => kcalAfter(row, person.weightKg, ...swings.slice(0, index + 1)));
      const jumps = days.slice(1).map((kcal, index) => kcal - days[index]!);
      // Arriving is one real change: the plan ends. After that nothing may jump, and it must never go back.
      expect(jumps.filter((jump) => Math.abs(jump) >= 100).length, `${name}, ${size} kg`).toBeLessThanOrEqual(1);
      const arrived = days.findIndex((kcal) => Math.abs(kcal - row.targets.kcal) >= 100);
      expect(arrived, name).toBeGreaterThanOrEqual(0);
      for (const kcal of days.slice(arrived)) expect(Math.abs(kcal - days[arrived]!), `${name}, ${size} kg`).toBeLessThan(100);
    }
  });

  it("allow a deficit again only clearly above BMI 20", () => {
    const person: Person = { ...loser, heightCm: 180, weightKg: 68, targetWeightKg: null };
    const at = (mass: number) => mass * 1.8 ** 2;
    expect(after(decided(person), 68, at(19.9), at(20.6)).light).toBe(true);
    expect(kcalAfter(decided(person), 68, at(19.9), at(20.6))).toBeGreaterThanOrEqual(maintenanceKcal({ ...person, weightKg: at(20.6) }));
    expect(kcalAfter(decided(person), 68, at(19.9), at(20.8))).toBe(decided(person).targets.kcal);
  });
});
