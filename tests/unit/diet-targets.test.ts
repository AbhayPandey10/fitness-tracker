import { describe, expect, it } from "vitest";
import { reviewTargets } from "@/features/diet/review";
import { floorKcal, goalChange, maintenanceKcal, referenceWeight, restingKcal, withEnergy, workOutTargets, type Person } from "@/features/diet/targets";
import { ACTIVITY, PHYSIQUES } from "@/features/onboarding/options";
import { bmi } from "@/features/onboarding/steps";
import { GOALS } from "@/features/plan/options";
import { addDays } from "@/lib/days";
import { DAY, testPerson } from "./diet-sample";

const keys = <T extends string>(options: Record<T, unknown>) => Object.keys(options) as T[];
/** Every mix of these answers, about 390,000 people. */
function* people(): Generator<Person> {
  for (const sex of ["MALE", "FEMALE"] as const) for (const age of [14, 17, 18, 19, 45, 90]) for (const heightCm of [120, 150, 170, 200, 230]) for (const weightKg of [30, 45, 53, 58, 80, 120, 300])
    for (const physique of keys(PHYSIQUES)) for (const goal of keys(GOALS)) for (const activity of keys(ACTIVITY)) for (const targetWeightKg of [null, 40, 100])
      for (const [trainingDays, minutes] of [[1, 20], [4, 45], [7, 90]] as const) yield { sex, age, heightCm, weightKg, physique, goal, targetWeightKg, experience: age < 40 ? "new" : "advanced", activity, trainingDays, minutes };
}
/** Collects problems, because an expect for each person would be far too slow. */
function problemsOf(check: (person: Person) => (string | false)[]) {
  const found: string[] = [];
  let count = 0;
  for (const person of people()) {
    count++;
    for (const problem of check(person)) if (problem && found.length < 5) found.push(`${problem}: ${JSON.stringify(person)}`);
  }
  expect(count).toBeGreaterThan(300_000);
  return found;
}

describe("daily targets", () => {
  it("uses the Mifflin-St Jeor formula", () => {
    expect(restingKcal(testPerson)).toBe(1552.5);
    expect(restingKcal({ sex: "FEMALE", age: 30, heightCm: 165, weightKg: 60 })).toBe(1320.25);
  });

  it("starts the test user around maintenance, not on a diet", () => {
    for (const trainingDays of [4, 5]) for (const activity of keys(ACTIVITY)) {
      const person = { ...testPerson, trainingDays, activity };
      const { targets, working, notes } = workOutTargets(person);
      expect(goalChange(person).kcal).toBe(0);
      expect(targets.kcal - maintenanceKcal(person)).toBeGreaterThanOrEqual(0);
      expect(targets.kcal - maintenanceKcal(person)).toBeLessThan(10);
      expect(targets.protein / 58).toBeGreaterThanOrEqual(1.6);
      expect(targets.protein / 58).toBeLessThanOrEqual(2.2);
      expect(working.map((step) => step.label)).toEqual(expect.arrayContaining(["Energy at rest", "Energy you use in a day", "Your goal", "Protein"]));
      expect(notes.join(" ")).toContain("isn't medical advice");
    }
    expect(workOutTargets(testPerson).targets).toEqual({ kcal: 2180, protein: 105, carbs: 292, fat: 66, fibre: 31, waterMl: 2050 });
  });

  it("keeps every safety limit for everyone", () => {
    expect(problemsOf((person) => {
      const { kcal } = workOutTargets(person).targets;
      const maintenance = maintenanceKcal(person);
      const lowest = Math.max(restingKcal(person), person.sex === "MALE" ? 1500 : 1200);
      const perWeek = ((kcal - maintenance) * 7) / 7700 / person.weightKg;
      // The hair of room below is for computer rounding only.
      const fragile = person.age < 18 || bmi(person.weightKg, person.heightCm) < 18.5;
      return [
        kcal < lowest && "below the lower limit",
        fragile && kcal < maintenance - 0.001 && "a deficit for someone under 18 or underweight",
        perWeek < -0.00701 && "loses too fast",
        kcal < maintenance * 0.8 && "more than 20% below",
        // 10 kcal of rounding, unless the lower limit itself is above what the person uses.
        kcal > lowest + 10 && kcal - 10 > maintenance + (person.weightKg * 0.005 * 7700) / 7 && "gains too fast",
      ];
    })).toEqual([]);
  }, 60_000);

  it("gives everyone sensible protein, fat, carbs, fibre and water that add up", () => {
    expect(problemsOf((person) => {
      const { kcal, protein, carbs, fat, fibre, waterMl } = workOutTargets(person).targets;
      const weight = referenceWeight(person);
      return [
        (protein / weight < 1.6 || protein / weight > 2.2 + 1 / weight) && "protein out of range",
        (fat < 0.8 * weight || fat * 9 < 0.2 * kcal) && "too little fat",
        carbs < 40 && "hardly any carbs",
        Math.abs(protein * 4 + carbs * 4 + fat * 9 - kcal) > 4 && "does not add up",
        Math.abs(fibre - (14 * kcal) / 1000) > 1 && "fibre out of range",
        (waterMl < 1500 || waterMl > 4000) && "water out of range",
      ];
    })).toEqual([]);
  }, 60_000);

  it("does lower energy for an adult who wants to lose fat and safely can", () => {
    const person: Person = { ...testPerson, age: 30, weightKg: 90, goal: "fat_loss", physique: "heavier" };
    expect(workOutTargets(person).targets.kcal).toBeLessThan(maintenanceKcal(person) * 0.9);
  });

  it("never goes below the limit, whatever energy is asked for", () => {
    for (const age of [15, 30]) expect(withEnergy({ ...testPerson, age }, 500, "").targets.kcal).toBe(floorKcal({ ...testPerson, age }));
  });
});

describe("review of targets", () => {
  const person = testPerson;
  const { targets } = workOutTargets(person);
  const weights = (perWeek: number, days = [0, 4, 8, 12, 16, 20], start = person.weightKg) => days.map((after) => ({ day: addDays(DAY, after - 20), kg: start + (perWeek * after) / 7 }));
  const review = (change: Partial<Parameters<typeof reviewTargets>[0]> = {}) => reviewTargets({ weights: weights(0), targets, goal: person.goal, person, today: DAY, ...change });

  it("says nothing without enough days, weigh-ins or a recent one", () => {
    expect(review({ weights: weights(-1, [8, 12, 16, 20]) })).toBeNull();
    expect(review({ weights: weights(-1, [0, 10, 20]) })).toBeNull();
    expect(review({ weights: weights(-1).map(({ day, kg }) => ({ day: addDays(day, -10), kg })) })).toBeNull();
    expect(review({ weights: [] })).toBeNull();
  });
  it("says nothing when weight moves as planned", () => {
    expect(review()).toBeNull();
    expect(review({ weights: weights(0.08) })).toBeNull();
  });
  it("suggests a small, honest change otherwise", () => {
    const down = review({ weights: weights(-0.5) })!;
    expect(down.targets.kcal).toBe(targets.kcal + 150);
    expect(down.message).toContain("down by about 0.5 kg a week");
    expect(down.message).toContain("150 kcal more");
    expect(review({ weights: weights(0.2) })!.targets.kcal).toBe(targets.kcal - 150);
  });
  it("never crosses the floors or 150 kcal, for anyone and any trend", () => {
    const problems: string[] = [];
    let count = 0;
    for (const age of [15, 17, 18, 30, 80]) for (const weightKg of [40, 50, 58, 75, 110, 180]) for (const goal of keys(GOALS)) for (const sex of ["MALE", "FEMALE"] as const) for (const perWeek of [-2, -0.7, -0.2, 0, 0.2, 0.7, 2]) {
      const other: Person = { ...person, age, weightKg, goal, sex };
      const start = workOutTargets(other).targets;
      const result = reviewTargets({ weights: weights(perWeek, undefined, weightKg), targets: start, goal, person: other, today: DAY });
      count++;
      if (!result) continue;
      const off = result.targets.kcal - start.kcal;
      if (result.targets.kcal < floorKcal(other) || Math.abs(off) > 150 || !result.message.includes(off > 0 ? "more a day" : "less a day")) problems.push(JSON.stringify({ other, perWeek, off }));
    }
    expect(count).toBe(2100);
    expect(problems).toEqual([]);
  });
});
