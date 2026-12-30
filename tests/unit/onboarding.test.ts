import { describe, expect, it } from "vitest";
import { checkStep, isComplete, lowestTarget, nextOpenStep, readDraft, type Draft, type Entries } from "@/features/onboarding/steps";

const you = (change: Entries = {}): Entries => ({ units: ["METRIC"], age: ["19"], sex: ["MALE"], heightCm: ["170"], weightKg: ["58"], ...change });
const draftWith = (change: Entries = {}): Draft => {
  const result = checkStep("you", you(change), {});
  if (!result.ok) throw new Error(JSON.stringify(result.errors));
  return { you: result.value };
};
const goal = (change: Entries = {}): Entries => ({ goal: ["muscle"], targetWeightKg: [""], ...change });

describe("onboarding answers", () => {
  it("stores metric values whichever units are typed", () => {
    const result = checkStep("you", you({ units: ["IMPERIAL"], feet: ["5"], inches: ["7"], weightLb: ["128"] }), {});
    expect(result).toMatchObject({ ok: true, value: { heightCm: 170.2, weightKg: 58.06 } });
  });
  it("accepts a comma as the decimal point", () => expect(checkStep("you", you({ weightKg: ["58,5"] }), {})).toMatchObject({ value: { weightKg: 58.5 } }));
  it.each([[{ age: ["13"] }, "age"], [{ age: [""] }, "age"], [{ age: ["19.5"] }, "age"], [{ heightCm: ["17"] }, "heightCm"], [{ weightKg: ["abc"] }, "weightKg"], [{ sex: [] }, "sex"]])("explains what is wrong with %o", (change, field) => {
    const result = checkStep("you", you(change as Entries), {});
    expect(result.ok ? {} : result.errors).toHaveProperty(field);
  });

  it("never sets a target below a healthy weight", () => {
    const result = checkStep("goal", goal({ targetWeightKg: ["50"] }), draftWith({ weightKg: ["70"] }));
    expect(result).toMatchObject({ ok: false, errors: { targetWeightKg: expect.stringContaining(`${lowestTarget(170)} kg`) } });
  });
  it("never plans weight loss for under-18s or underweight people", () => {
    for (const change of [{ age: ["16"], weightKg: ["80"] }, { age: ["25"], weightKg: ["50"] }]) {
      expect(checkStep("goal", goal({ goal: ["fat_loss"] }), draftWith(change))).toMatchObject({ ok: false, errors: { goal: expect.any(String) } });
      expect(checkStep("goal", goal({ targetWeightKg: [String(Number(change.weightKg[0]) - 2)] }), draftWith(change)).ok).toBe(false);
      expect(checkStep("goal", goal(), draftWith(change)).ok).toBe(true);
    }
    expect(checkStep("goal", goal({ goal: ["fat_loss"] }), draftWith({ weightKg: ["80"] })).ok).toBe(true);
  });

  it("lets an allergy override a food preference, and vegan rule out both", () => {
    const food = (change: Entries) => checkStep("food", { dietType: ["vegetarian"], eggs: ["yes"], dairy: ["yes"], ...change }, {});
    expect(food({})).toMatchObject({ value: { eggs: true, dairy: true } });
    expect(food({ eggs: ["no"] })).toMatchObject({ value: { eggs: false, dairy: true } });
    expect(food({ allergies: ["egg", "milk"] })).toMatchObject({ value: { eggs: false, dairy: false } });
    expect(food({ dietType: ["vegan"] })).toMatchObject({ value: { eggs: false, dairy: false } });
  });

  it("asks which days are at the gym when training at both", () => {
    const draft: Draft = { week: { days: [1, 3], minutes: 45 } };
    const place = (gymDays: string[]) => checkStep("place", { location: ["both"], gymDays, home: ["band"], gym: ["cables"], "kg.band": ["5, 15"] }, draft);
    expect(place([]).ok).toBe(false);
    expect(place(["1", "3"]).ok).toBe(false);
    expect(place(["3"])).toMatchObject({ ok: true, value: { kg: { band: [5, 15] } } });
  });
  it("rejects weights that are not numbers, and equipment that does not belong", () => {
    expect(checkStep("place", { location: ["home"], home: ["band"], "kg.band": ["heavy"] }, {})).toMatchObject({ errors: { "kg.band": expect.any(String) } });
    expect(checkStep("place", { location: ["home"], home: ["leg_press"] }, {}).ok).toBe(false);
  });

  it("asks again for saved answers that no longer fit", () => {
    const draft = readDraft({ ...draftWith(), shape: { physique: "gone" }, level: "nonsense" });
    expect(draft.you).toBeDefined();
    expect(nextOpenStep(draft)).toBe("shape");
    expect(isComplete(draft)).toBe(false);
    expect(readDraft(null)).toEqual({});
  });
});
