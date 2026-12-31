import { describe, expect, it } from "vitest";
import { reviewTargets } from "@/features/diet/review";
import { activityFactor, floorKcal, goalChange, maintenanceKcal, referenceWeight, restingKcal, withEnergy, workOutTargets, type Person } from "@/features/diet/targets";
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
      const fragile = person.age < 18 || bmi(person.weightKg, person.heightCm) < 20;
      return [
        kcal < lowest && "below the lower limit",
        fragile && kcal < maintenance - 0.001 && "a deficit for someone under 18 or light",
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
        carbs < Math.min(98, (maintenanceKcal(person) - weight * 13.6) / 4 - 3) && "hardly any carbs",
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

  it("counts work, training and goals", () => {
    const factors = (["sitting", "light", "active", "very_active"] as const).map((activity) => activityFactor({ activity, trainingDays: 4, minutes: 45 }));
    expect(factors.map((factor) => Number(factor.toFixed(2)))).toEqual([1.4, 1.52, 1.68, 1.85]);
    const share = (change: Partial<Person>) => {
      const person = { ...testPerson, age: 30, ...change };
      return goalChange(person).kcal / maintenanceKcal(person);
    };
    expect(share({ weightKg: 85, physique: "heavier" })).toBeCloseTo(-0.12, 5);
    expect(share({ weightKg: 72, goal: "fat_loss" })).toBeCloseTo(-0.17, 5);
    // BMI 21: light, so a smaller deficit. BMI 19.4: none.
    expect(share({ weightKg: 60.7, goal: "fat_loss" })).toBeCloseTo(-0.08, 5);
    expect(share({ weightKg: 56, goal: "fat_loss" })).toBe(0);
  });

  it("ends every deficit at the target weight, and says why", () => {
    for (const goal of keys(GOALS)) for (const physique of keys(PHYSIQUES)) {
      const person: Person = { ...testPerson, age: 40, weightKg: 90, goal, physique, targetWeightKg: 90 };
      const { working, targets } = workOutTargets(person);
      expect([goalChange(person).kcal < 0, targets.kcal >= maintenanceKcal(person)]).toEqual([false, true]);
      if (goalChange({ ...person, targetWeightKg: 80 }).kcal < 0) expect(working.find((step) => step.label === "Your goal")!.detail).toContain("at your target weight");
    }
  });

  it("changes protein and fat gradually with weight", () => {
    for (const goal of keys(GOALS)) for (let weightKg = 60; weightKg < 130; weightKg++) {
      const at = (kg: number) => workOutTargets({ ...testPerson, age: 40, physique: "average", weightKg: kg, goal, targetWeightKg: 50 }).targets;
      // Where the deficit itself begins or grows, a step is real.
      const part = (kg: number) => { const person: Person = { ...testPerson, age: 40, physique: "average", weightKg: kg, goal, targetWeightKg: 50 }; return goalChange(person).kcal / maintenanceKcal(person); };
      const step = Math.abs(part(weightKg) - part(weightKg + 1)) < 0.001;
      if (step) expect(Math.abs(at(weightKg + 1).protein - at(weightKg).protein), `${goal} ${weightKg}`).toBeLessThanOrEqual(4);
      if (step) expect(Math.abs(at(weightKg + 1).fat - at(weightKg).fat), `${goal} ${weightKg}`).toBeLessThanOrEqual(3);
    }
  });

  it("leaves room for carbs when a small older person loses weight", () => {
    const { targets } = workOutTargets({ ...testPerson, sex: "FEMALE", age: 75, heightCm: 152, weightKg: 66, physique: "heavier", goal: "fat_loss", trainingDays: 2, minutes: 30 });
    expect(targets.carbs).toBeGreaterThanOrEqual(99);
  });

  it("suggests a doctor to anyone underweight, kindly", () => {
    const notes = workOutTargets({ ...testPerson, weightKg: 50 }).notes.join(" ");
    expect(notes).toContain("asking a doctor");
    expect(notes).not.toContain("on purpose");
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
    expect(down.message).toContain("down by about 0.5\u00a0kg a week");
    expect(down.message).toContain("150\u00a0kcal more");
    expect(review({ weights: weights(0.2) })!.targets.kcal).toBe(targets.kcal - 150);
  });
  it("uses the person's own units", () => {
    const { message } = review({ weights: weights(-0.5), units: "IMPERIAL" })!;
    expect(message).toContain("down by about 1.1\u00a0lb a week");
    expect(message).not.toContain("kg");
  });
  it("stops raising at 25% above the formula and suggests a doctor", () => {
    let now = targets;
    let last = review({ weights: weights(-0.5), targets: now });
    for (let times = 0; times < 20 && last && last.targets.kcal !== now.kcal; times++) {
      now = last.targets;
      last = review({ weights: weights(-0.5), targets: now });
    }
    expect(now.kcal).toBeLessThanOrEqual(targets.kcal * 1.25);
    expect(now.kcal).toBeGreaterThan(targets.kcal * 1.2);
    expect(last!.targets).toEqual(now);
    expect(last!.message).toContain("doctor");
  });
  it("doesn't call a planned deficit high", () => {
    const man: Person = { ...person, age: 40, heightCm: 180, weightKg: 95, physique: "heavier", goal: "fat_loss" };
    const at = (kcal: number) => review({ person: man, goal: "fat_loss", weights: weights(-1.5, undefined, 95), targets: { ...targets, kcal } })!;
    // Above 25% more than the deficit, but close to what this person uses.
    const planned = workOutTargets(man).targets.kcal;
    const kcal = Math.ceil((planned * 1.25) / 10) * 10 + 50;
    expect(kcal).toBeLessThan(maintenanceKcal(man) * 1.1);
    expect(at(kcal).targets.kcal).toBe(kcal + 150);
    expect(at(Math.ceil(maintenanceKcal(man) * 1.25)).message).toBe("You've been losing about 1.5\u00a0kg a week, even though your target is already high. Keep eating this much, and please see a doctor soon to find out why. Your weigh-ins will help them.");
  });
  it("ignores one mistyped weight", () => {
    const typed = weights(0).map((item, index) => (index === 3 ? { ...item, kg: 158 } : item));
    expect(review({ weights: typed })).toBeNull();
  });
  it("waits while the newest weigh-in looks mistyped", () => {
    const boy: Person = { ...person, age: 16 };
    const real = weights(-0.7);
    const start = workOutTargets(boy).targets;
    expect(review({ person: boy, targets: start, weights: real })).not.toBeNull();
    const typed = real.map((item, index) => (index === 5 ? { ...item, kg: 156 } : item));
    const wrong: Person = { ...boy, weightKg: 156 };
    expect(review({ person: wrong, targets: { ...start, kcal: floorKcal(wrong) }, weights: typed })).toBeNull();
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
      if (result.targets.kcal < floorKcal(other) || Math.abs(off) > 150 || (off === 0 ? !result.message.includes("doctor") : !result.message.includes(off > 0 ? "more a day" : "less a day"))) problems.push(JSON.stringify({ other, perWeek, off }));
    }
    expect(count).toBe(2100);
    expect(problems).toEqual([]);
  });
});
