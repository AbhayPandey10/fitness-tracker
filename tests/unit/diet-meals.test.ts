import { describe, expect, it } from "vitest";
import { allowed } from "@/features/diet/filter";
import { bestScale, misfit, nutrientsOf, ofGrams, scalesOf, times } from "@/features/diet/portion";
import { DAYS_BACK, extraCost, rankMeals, type RankInput } from "@/features/diet/rank";
import { aimFor, normalFor, remainingFor } from "@/features/diet/remaining";
import { nextSlot, slotsFor } from "@/features/diet/slots";
import { addUp } from "@/features/diet/sums";
import { workOutTargets } from "@/features/diet/targets";
import { NUTRIENTS, type Allergen, type DietRules, type Logged, type MealInfo, type Nutrients } from "@/features/diet/types";
import { ALLERGIES, DIETS } from "@/features/onboarding/options";
import { addDays } from "@/lib/days";
import { DAY, everything, log, mealOf, meals, slots4, testPerson, testRules } from "./diet-sample";

const { targets } = workOutTargets(testPerson);
/** Numbers and units are held together, which these tests don't look at. */
const plain = (text: string) => text.replaceAll("\u00a0", " ");
const rank = (change: Partial<RankInput> = {}) => rankMeals({ meals, rules: testRules, marks: {}, recent: [], targets, logs: [], slots: slots4, slotId: "lunch", day: DAY, today: DAY, page: 0, ...change }).map((option) => ({ ...option, reason: plain(option.reason) }));
const ids = (options: ReturnType<typeof rank>) => options.map((option) => option.meal.id);
const share = (nutrients: Nutrients) => (nutrients.protein * 4) / nutrients.kcal;
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const breakfast = normalFor(targets, slots4[0]!);
/** About the planned energy, but nearly all carbs. */
const carbBreakfast = log("breakfast", { kcal: 550, protein: 6, carbs: 125, fat: 3, fibre: 4 });

describe("meal times", () => {
  it("are in time order, with shares that add up to 1", () => {
    const names = [3, 4, 5, 6].map((count) => slotsFor(count).map((slot) => slot.id));
    expect(names).toEqual([
      ["breakfast", "lunch", "dinner"], ["breakfast", "lunch", "snack", "dinner"],
      ["breakfast", "snack-2", "lunch", "snack", "dinner"], ["breakfast", "snack-2", "lunch", "snack", "dinner", "snack-3"],
    ]);
    for (const count of [3, 4, 5, 6]) expect(slotsFor(count).reduce((sum, slot) => sum + slot.share, 0)).toBeCloseTo(1, 10);
  });
  it("open the next one by what was logged and the time", () => {
    const next = (logged: string[], hour: number | null) => nextSlot(slots4, logged.map((slot) => ({ slot })), hour);
    expect(next([], null)).toBe("breakfast");
    expect(next([], 8)).toBe("breakfast");
    expect([10, 11, 15, 16, 17, 18].map((hour) => next([], hour))).toEqual(["breakfast", "lunch", "lunch", "snack", "snack", "dinner"]);
    expect(next(["breakfast"], 8)).toBe("lunch");
    expect(next(["lunch"], 17)).toBe("snack");
    expect(next(["lunch", "dinner"], 20)).toBe("breakfast");
    expect(next(slots4.map((slot) => slot.id), 20)).toBeNull();
  });
});

describe("portions", () => {
  it("adds up ingredients and scales them", () => {
    const one = nutrientsOf(mealOf("plain-rice"), 1);
    expect(one.kcal).toBe(Math.round(360 * 1.3 + 40 * 1.5 + 88.4));
    expect(nutrientsOf(mealOf("plain-rice"), 2).kcal).toBe(Math.round((360 * 1.3 + 40 * 1.5 + 88.4) * 2));
  });
  it("keeps small amounts exact, so they can grow again", () => {
    const cucumber = { kcal: 15, protein: 0.7, carbs: 3.6, fat: 0.1, fibre: 0.5 };
    expect(times(ofGrams(cucumber, 2), 100).kcal).toBeCloseTo(30, 6);
    expect(times(ofGrams(cucumber, 2), 100).protein).toBeCloseTo(1.4, 6);
  });
  it("picks the allowed portion closest to what is wanted", () => {
    const meal = mealOf("lentils-rice");
    expect(scalesOf({ least: 0.5, most: 1.5, step: 0.5 })).toEqual([0.5, 1, 1.5]);
    for (const kcal of [100, 400, 700, 5000]) {
      const want = { ...breakfast, kcal };
      const best = bestScale(meal, want);
      expect(scalesOf(meal)).toContain(best);
      for (const scale of scalesOf(meal)) expect(misfit(nutrientsOf(meal, best), want)).toBeLessThanOrEqual(misfit(nutrientsOf(meal, scale), want) + 1e-9);
    }
  });
});

describe("what is left", () => {
  const lunch = normalFor(targets, slots4[1]!);
  const wantFor = (logs: Logged[], slotId = "lunch") => remainingFor(targets, logs, slots4, slotId);
  it("is the normal meal before anything is logged and after a breakfast as planned", () => {
    expect(wantFor([]).slot.kcal).toBeCloseTo(lunch.kcal, -1);
    expect(wantFor([log("breakfast", breakfast)]).slot.kcal).toBeCloseTo(lunch.kcal, -1);
  });
  it("asks for more protein and fewer carbs after a high-carb breakfast", () => {
    const { slot, day } = wantFor([carbBreakfast]);
    expect(day.protein).toBe(targets.protein - 6);
    expect(slot.protein).toBeGreaterThan(lunch.protein * 1.2);
    expect(slot.carbs).toBeLessThan(lunch.carbs * 0.85);
  });
  it("only partly makes up for a skipped meal", () => {
    const { slot } = wantFor([log("breakfast", {}, { status: "skipped" })]);
    expect(slot.kcal).toBeGreaterThan(lunch.kcal * 1.1);
    expect(slot.kcal).toBeLessThan(lunch.kcal * 1.25);
  });
  it("says how far over the day is, but keeps meals between 60 and 150%, whatever was logged", () => {
    expect(wantFor([log("breakfast", { kcal: 6000 })]).day.kcal).toBe(targets.kcal - 6000);
    let count = 0;
    for (const size of [3, 4, 5, 6]) for (const factor of [0, 0.2, 1, 3, 20]) for (const status of ["eaten", "skipped", "out"] as const) {
      const slots = slotsFor(size);
      for (let upTo = 0; upTo < slots.length; upTo++) for (const slot of slots.slice(upTo)) {
        const logs = slots.slice(0, upTo).map((done) => log(done.id, status === "skipped" ? {} : Object.fromEntries(NUTRIENTS.map((key) => [key, targets[key] * done.share * factor])), { status }));
        const want = remainingFor(targets, logs, slots, slot.id).slot;
        for (const key of NUTRIENTS) {
          count++;
          expect(want[key]).toBeGreaterThanOrEqual(targets[key] * slot.share * 0.6 - 0.5);
          expect(want[key]).toBeLessThanOrEqual(targets[key] * slot.share * 1.5 + 0.5);
        }
      }
    }
    expect(count).toBeGreaterThan(2000);
  });
  it("offers a small addition after a full meal, the rest of one after a coffee, and a whole one after a skip", () => {
    const small = wantFor([log("breakfast", breakfast), log("lunch", lunch)]).slot.kcal;
    expect(small).toBeGreaterThan(lunch.kcal * 0.3);
    expect(small).toBeLessThan(lunch.kcal * 0.6);
    expect(wantFor([log("lunch", { kcal: 40 })]).slot.kcal).toBeGreaterThan(lunch.kcal * 0.85);
    expect(wantFor([log("breakfast", breakfast), log("lunch", {}, { status: "skipped" })]).slot.kcal).toBeGreaterThan(lunch.kcal * 0.95);
  });
  it("counts food logged at a meal time the person no longer has", () => {
    expect(wantFor([log("snack-2", { kcal: 900 })]).day.kcal).toBe(targets.kcal - 900);
  });
});

describe("suggestions", () => {
  it("shift lunch to clearly more protein after a high-carb, low-protein breakfast, and still fit", () => {
    for (const rules of [testRules, everything, { ...testRules, dietType: "vegan" as const, dairy: false }]) for (let ahead = 0; ahead < 7; ahead++) {
      const day = addDays(DAY, ahead);
      const before = rank({ rules, day, logs: [log("breakfast", breakfast, { day })] });
      const after = rank({ rules, day, today: day, logs: [{ ...carbBreakfast, day }] });
      const want = remainingFor(targets, [carbBreakfast], slots4, "lunch").slot;
      expect(ids(after)).not.toEqual(ids(before));
      expect(mean(after.map((option) => share(option.nutrients)))).toBeGreaterThan(mean(before.map((option) => share(option.nutrients))) * 1.1);
      expect(mean(after.map((option) => option.nutrients.protein))).toBeGreaterThan(mean(before.map((option) => option.nutrients.protein)));
      expect(Math.abs(mean(after.map((option) => option.nutrients.kcal)) / want.kcal - 1)).toBeLessThan(0.15);
      expect(after.some((option) => option.reason === `High protein: you have ${Math.round(targets.protein - 6)} g left today`)).toBe(true);
    }
  });

  it("never break diet or allergy rules, on any page, with every meal a favourite and logged before", () => {
    const marks = Object.fromEntries(meals.map((meal) => [meal.id, "favourite" as const]));
    const recent = meals.map((meal, index) => log("lunch", { kcal: 500 }, { mealId: meal.id, day: addDays(DAY, -1 - (index % 5)) }));
    let shown = 0;
    for (const dietType of Object.keys(DIETS) as DietRules["dietType"][]) for (const eggs of [true, false]) for (const dairy of [true, false]) for (const allergy of [null, ...(Object.keys(ALLERGIES) as Allergen[])]) {
      const rules: DietRules = { ...everything, dietType, eggs, dairy, allergies: allergy ? [allergy] : [] };
      for (const { id: slotId } of slots4) for (const page of [0, 1, 2, 3, 7, -1]) for (const option of rank({ rules, marks, recent, slotId, page })) {
        shown++;
        if (!allowed(option.meal, rules)) throw new Error(`${option.meal.id} for ${JSON.stringify(rules)}`);
      }
    }
    expect(shown).toBeGreaterThan(5000);
  }, 60_000);

  it("give 4 to 6 different meals, and fewer only when fewer are allowed", () => {
    for (let size = 0; size <= 20; size++) {
      const some = meals.filter((meal) => meal.slots.includes("lunch")).slice(0, size);
      for (let page = 0; page < 6; page++) {
        const options = rank({ meals: some, rules: everything, page });
        expect(options.length).toBeGreaterThanOrEqual(Math.min(4, some.length));
        expect(options.length).toBeLessThanOrEqual(6);
        expect(new Set(ids(options)).size).toBe(options.length);
      }
      const all = Array.from({ length: Math.max(1, Math.ceil(size / 5)) }, (_, page) => ids(rank({ meals: some, rules: everything, page }))).flat();
      expect(new Set(all).size).toBe(some.length);
    }
  });
  it("show new meals on the next page and start again after the last", () => {
    const [first, second] = [rank(), rank({ page: 1 })];
    expect(ids(second).filter((id) => ids(first).includes(id))).toEqual([]);
    const pages = Math.ceil(meals.filter((meal) => meal.slots.includes("lunch") && allowed(meal, testRules)).length / 5);
    expect(rank({ page: pages })).toEqual(first);
  });
  it("borrow from a similar meal time when there are too few", () => {
    const options = rank({ meals: [mealOf("tofu-rice"), mealOf("lentils-rice"), mealOf("paneer-bread"), mealOf("tofu-bread")].map((meal) => ({ ...meal, slots: ["dinner"] })) });
    expect(options).toHaveLength(4);
  });

  it("are the same for the same input, whatever the order of the meals", () => {
    expect(rank({ meals: [...meals].reverse() })).toEqual(rank());
  });
  it("differ from each other", () => {
    const main = (id: string) => id.replace(/^small-/, "").split("-")[0];
    expect(new Set(ids(rank({ rules: everything })).map(main)).size).toBeGreaterThanOrEqual(4);
  });
  it("avoid what was eaten in the last days, prefer favourites and leave out hidden meals", () => {
    const top = ids(rank())[0]!;
    expect(ids(rank({ recent: [log("lunch", {}, { mealId: top, day: addDays(DAY, -1) })] }))).not.toContain(top);
    expect(ids(rank({ recent: [log("lunch", {}, { mealId: top, day: addDays(DAY, -1 - DAYS_BACK) })] }))[0]).toBe(top);
    const place = (id: string, marks: RankInput["marks"]) => rank({ marks }).concat(rank({ marks, page: 1 }), rank({ marks, page: 2 })).findIndex((option) => option.meal.id === id);
    const liked = ids(rank({ page: 1 }))[0]!;
    expect(place(liked, { [liked]: "favourite" })).toBeLessThan(place(liked, {}));
    for (let page = 0; page < 6; page++) expect(ids(rank({ page, marks: { [top]: "hidden" } }))).not.toContain(top);
  });
  it("stay real meals when the person is far over", () => {
    for (const slotId of ["lunch", "snack", "dinner"]) {
      const normal = normalFor(targets, slots4.find((slot) => slot.id === slotId)!);
      const options = rank({ slotId, logs: [log("breakfast", { kcal: 9000, protein: 200, carbs: 900, fat: 400, fibre: 50 })] });
      expect(options.length).toBeGreaterThanOrEqual(4);
      expect(mean(options.map((option) => option.nutrients.kcal))).toBeGreaterThan(normal.kcal * 0.5);
    }
  });

  it("give short reasons that are true", () => {
    const cases: Partial<RankInput>[] = [{}, { logs: [carbBreakfast] }, { logs: [log("breakfast", { kcal: 1500, protein: 20, carbs: 200, fat: 60 })] }, { logs: [log("breakfast", {}, { status: "skipped" })] }, { rules: { ...everything, budget: "low" }, slotId: "dinner" }, { slotId: "snack" }, { marks: { "tofu-rice": "favourite" } }, { logs: [log("breakfast", { kcal: 3000, protein: 200 })] }];
    for (const change of cases) for (const page of [0, 1]) {
      const eaten = addUp((change.logs ?? []).map((item) => item.nutrients));
      const slot = slots4.find((item) => item.id === (change.slotId ?? "lunch"))!;
      for (const { reason, nutrients, meal } of rank({ ...change, page })) {
        expect(reason.length).toBeLessThanOrEqual(60);
        const number = Number(/[\d,]+/.exec(reason)?.[0].replace(",", ""));
        if (reason.startsWith("High protein")) expect([share(nutrients) >= 0.2, number, number > 0]).toEqual([true, Math.round(targets.protein - eaten.protein), true]);
        else if (reason.startsWith("Lighter")) expect(nutrients.kcal < targets.kcal * slot.share && eaten.kcal > breakfast.kcal && eaten.kcal < targets.kcal).toBe(true);
        else if (reason.startsWith("More filling")) expect([nutrients.kcal > targets.kcal * slot.share, number]).toEqual([true, targets.kcal - eaten.kcal]);
        else if (reason.startsWith("Ready in")) expect(number).toBe(meal.minutes);
        else if (reason.startsWith("Plenty of fibre")) expect(number).toBe(Math.round(nutrients.fibre));
        else if (reason.startsWith("Fits")) expect(eaten.kcal + nutrients.kcal <= targets.kcal && number % 10 === 0 && Math.abs(number / nutrients.kcal - 1)).toBeLessThan(0.13);
        else if (reason.startsWith("A normal size")) expect(Math.abs(nutrients.kcal / (targets.kcal * slot.share) - 1)).toBeLessThanOrEqual(0.16);
        else if (reason.startsWith("One of")) expect(change.marks?.[meal.id]).toBe("favourite");
        else if (reason.startsWith("Made from")) expect(extraCost(meal)).toBeLessThanOrEqual(0.3);
        else expect(reason).toBe(`${Math.round(nutrients.protein)} g protein in ${nutrients.kcal} kcal`);
      }
    }
  });

  it("say nothing untrue when the day is far over, or after only a coffee", () => {
    const over = rank({ slotId: "dinner", logs: [log("lunch", { kcal: 2300, protein: 60, carbs: 300, fat: 90 })] });
    expect(over.filter((option) => /^(Fits|More filling)/.test(option.reason))).toEqual([]);
    const coffee = [log("breakfast", { kcal: 40, protein: 2, carbs: 4, fat: 2 })];
    for (const { id: slotId } of slots4) for (const page of [0, 1, 2]) expect(rank({ slotId, page, logs: coffee }).filter((option) => option.reason.startsWith("Lighter")), slotId).toEqual([]);
  });

  it("say each kind of thing once on a page, unless only the numbers are left to say", () => {
    for (const slotId of ["breakfast", "lunch", "dinner"]) for (const logs of [[], [carbBreakfast]]) for (const page of [0, 1, 2]) for (const today of [DAY, addDays(DAY, 1)]) {
      const kinds = rank({ slotId, logs, page, today }).map(({ reason }) => reason).filter((reason) => !/^\d/.test(reason)).map((reason) => reason.slice(0, 8));
      expect(new Set(kinds).size).toBe(kinds.length);
    }
  });

  it("don't talk about today on another day", () => {
    const reasons = (today: string) => [[], [carbBreakfast], [log("breakfast", {}, { status: "skipped" })]].flatMap((logs) => slots4.flatMap(({ id: slotId }) => [0, 1].flatMap((page) => rank({ slotId, logs, page, today }).map(({ reason }) => reason))));
    expect(reasons(DAY).some((reason) => reason.includes("left today"))).toBe(true);
    expect(reasons(addDays(DAY, 1)).filter((reason) => reason.includes("today"))).toEqual([]);
    expect(reasons(addDays(DAY, 1)).some((reason) => /^High protein: \d+ g$/.test(reason))).toBe(true);
  });

  it("are built for the energy shown, also after a 2,000 kcal breakfast", () => {
    const day = [log("breakfast", { kcal: 2000, protein: 60, carbs: 240, fat: 85, fibre: 20 })];
    for (const slot of slots4.slice(1)) {
      const aim = aimFor(targets, day, slots4, slot);
      expect(Math.abs(aim - remainingFor(targets, day, slots4, slot.id).slot.kcal)).toBeLessThanOrEqual(5);
      expect(aim).toBeGreaterThanOrEqual(0.6 * targets.kcal * slot.share - 5);
      if (slot.kind !== "snack") expect(Math.abs(mean(rank({ slotId: slot.id, logs: day }).map((option) => option.nutrients.kcal)) / aim - 1)).toBeLessThan(0.2);
    }
    // What was logged keeps its normal share.
    expect(aimFor(targets, day, slots4, slots4[0]!)).toBe(Math.round(breakfast.kcal / 10) * 10);
  });

  it("don't say lighter once the day is over its target, because the next meal is eaten as usual", () => {
    const eaten = (kcal: number) => [0, 1, 2].flatMap((page) => rank({ slotId: "dinner", page, logs: [log("lunch", { kcal, protein: 60, carbs: 200, fat: 50 })] })).filter(({ reason }) => reason.startsWith("Lighter"));
    expect(eaten(targets.kcal - 100).length).toBeGreaterThan(0);
    expect(eaten(targets.kcal + 100)).toEqual([]);
  });

  /** The same dish again, different in one thing only. */
  const twin = (id: string, change: Partial<MealInfo> = {}): MealInfo => ({ ...mealOf("tofu-rice"), minutes: 20, cuisine: "italian", ...change, id });
  const others = (count: number) => Array.from({ length: count }, (_, index) => twin(`other-${index}`));
  const scores = (change: Partial<RankInput>) => Object.fromEntries([0, 1, 2].flatMap((page) => rank({ ...change, page })).map((option) => [option.meal.id, option.score]));
  /** Two equal meals can differ by up to 4 points, so that they take turns. */
  const TURNS = 4;

  it("leave out meals that need the day before, but only for today and while enough others remain", () => {
    const soaked = twin("soaked", { ahead: true, minutes: 5 });
    expect(ids(rank({ meals: [soaked, ...others(4)] }))).not.toContain("soaked");
    expect(ids(rank({ meals: [soaked, ...others(4)], today: addDays(DAY, -1) }))).toContain("soaked");
    const few = rank({ meals: [soaked, ...others(3)] });
    expect(few).toHaveLength(4);
    expect(few.at(-1)).toMatchObject({ meal: { id: "soaked" }, reason: "Start the day before" });
    for (const today of [DAY, addDays(DAY, -1)]) for (const option of rank({ meals: [soaked, ...others(3)], today, logs: [log("breakfast", { kcal: 3000, protein: 200 })] })) if (option.meal.ahead) expect(option.reason).not.toContain("Ready in");
  });
  it("respect cooking time", () => {
    const rules = { ...testRules, cookingMinutes: 10 };
    const [quick, slow, slower] = [twin("quick", { minutes: 10 }), twin("slow", { minutes: 18 }), twin("slower", { minutes: 21 })];
    const result = scores({ rules, meals: [quick, slow, slower, ...others(3).map((meal) => ({ ...meal, minutes: 10 }))] });
    expect(result.slower).toBeUndefined();
    expect(result.quick! - result.slow!).toBeGreaterThan(25);
    expect(ids(rank({ rules, meals: [slower, quick, slow] }))).toContain("slower");
  });
  it("respect the budget", () => {
    const dear = twin("dear", { items: mealOf("tofu-rice").items.map((item) => ({ ...item, food: { ...item.food, cost: 3 } })) });
    const gap = (budget: DietRules["budget"]) => {
      const result = scores({ rules: { ...testRules, budget }, meals: [dear, twin("cheap", { items: dear.items.map((item) => ({ ...item, food: { ...item.food, cost: 1 } })) })] });
      return result.cheap! - result.dear!;
    };
    expect(gap("low")).toBeGreaterThan(TURNS * 2);
    expect(gap("medium")).toBeGreaterThan(TURNS);
    expect(Math.abs(gap("high"))).toBeLessThanOrEqual(TURNS);
  });
  it("don't pile up fibre", () => {
    const want = { kcal: 700, protein: 35, carbs: 90, fat: 20, fibre: 10 };
    expect(misfit({ ...want, fibre: 13 }, want)).toBe(0);
    expect(misfit({ ...want, fibre: 25 }, want)).toBeGreaterThan(0.15);
    expect(misfit({ ...want, fibre: 5 }, want)).toBeGreaterThan(0);
  });
  it("prefer chosen cuisines", () => {
    const result = scores({ meals: [twin("mine", { cuisine: "north_indian" }), twin("other")] });
    expect(result.mine! - result.other!).toBeGreaterThan(10);
  });
  it("keep two places for chosen cuisines when those fit nearly as well", () => {
    // Slow enough to lose more points than a chosen cuisine gives.
    const mine = (minutes: number) => [1, 2, 3].map((index) => twin(`mine-${index}`, { cuisine: "north_indian", minutes }));
    const own = (minutes: number) => rank({ meals: [...mine(minutes), ...others(8)] }).filter((option) => option.meal.cuisine === "north_indian").length;
    expect(own(45)).toBe(2);
    expect(own(60)).toBe(0);
  });
  it("move away from the same main food as yesterday", () => {
    const score = (recent: Logged[]) => scores({ meals: [mealOf("tofu-rice"), mealOf("tofu-bread")], recent })["tofu-rice"]!;
    expect(score([log("lunch", {}, { mealId: "tofu-bread", day: addDays(DAY, -1) })])).toBeCloseTo(score([]) - 5, 5);
    expect(score([log("lunch", {}, { mealId: "tofu-bread", day: addDays(DAY, -4) })])).toBe(score([]));
  });
  it("bring a meal back slowly over about two weeks", () => {
    const after = (days: number) => scores({ meals: [mealOf("tofu-rice")], recent: [log("lunch", {}, { mealId: "tofu-rice", day: addDays(DAY, -days) })] })["tofu-rice"]!;
    for (let days = 1; days <= DAYS_BACK; days++) expect(after(days + 1)).toBeGreaterThan(after(days));
  });

  it("are quick with 200 meals", () => {
    const many = Array.from({ length: 4 }, (_, copy) => meals.map((meal) => ({ ...meal, id: `${meal.id}-${copy}` }))).flat().slice(0, 200);
    const rules = { ...everything, dislikes: ["mushroom", "coriander", "blue cheese"] };
    rank({ meals: many, rules });
    const times = Array.from({ length: 20 }, () => {
      const start = performance.now();
      rank({ meals: many, rules, page: 1 });
      return performance.now() - start;
    }).sort((a, b) => a - b);
    // A few ms in practice. The quickest run says most about the code and least about a busy computer.
    expect(times[0]).toBeLessThan(25);
    console.log(`Ranking 200 meals: ${times[0]!.toFixed(1)} ms`);
  });
});
