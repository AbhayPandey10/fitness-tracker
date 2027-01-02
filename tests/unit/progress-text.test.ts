import { describe, expect, it } from "vitest";
import { beforeText, doubtText, numbersText, recordText, seconds, streakText } from "@/features/progress/text";
import type { Doubt, PersonalRecord, Streak } from "@/features/progress/types";

const record = (over: Partial<PersonalRecord>): PersonalRecord => ({ exerciseId: "a", name: "A", kind: "weight", value: 20, before: 18, set: { amount: 8, loadKg: 20 }, help: false, perSide: false, ...over });
const streak = (current: number) => streakText({ current, best: 9, thisWeek: false } as Streak);

describe("words about numbers", () => {
  it("writes sets and times", () => {
    expect(numbersText({ amount: 10, loadKg: 12 }, false, "METRIC")).toBe("12 kg × 10");
    expect(numbersText({ amount: 1, loadKg: null }, false, "METRIC")).toBe("1 rep");
    expect(numbersText({ amount: 45, loadKg: null }, true, "METRIC")).toBe("45 s");
    expect([seconds(119), seconds(120), seconds(150)]).toEqual(["119 s", "2 min", "2 min 30 s"]);
  });
  it("always calls a one-rep max an estimate", () => expect(recordText(record({ kind: "oneRepMax", value: 25 }), "METRIC").what).toMatch(/^Estimated/));
  it("says what was beaten, and nothing when listing bests", () => {
    expect(beforeText(record({}), "METRIC")).toBe("Before: 18 kg");
    expect(beforeText(record({ before: null }), "METRIC")).toBeNull();
  });
  it("names help records for what they are", () => expect(recordText(record({ help: true }), "METRIC").what).toBe("Least help"));
  it("speaks of a streak from two weeks on and stays quiet otherwise", () => expect([streak(0), streak(1), streak(3)]).toEqual([null, null, "3 weeks in a row"]));
  it("asks about a typo and says what it was compared with", () => {
    const { ask, why } = doubtText({ field: "load", value: 800, guess: 80, against: 78, because: "history" } as Doubt, false, "METRIC");
    expect(ask).toBe("800 kg? That looks like a typo.");
    expect(why).toContain("78 kg");
  });
});
