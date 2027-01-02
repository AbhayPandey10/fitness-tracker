import { describe, expect, it } from "vitest";
import { loadLabel, type LoadKind } from "@/features/exercises/load-label";
import { RATINGS } from "@/features/ranks/config";
import { BEGINNER, library } from "./ranks-people";

const loaded = library.filter((item) => item.loadType !== "bodyweight");
const kind = (item: (typeof library)[number]) => loadLabel({ ...item, exerciseId: item.id })?.kind ?? null;
const loadOf = (id: string) => { const rating = RATINGS[id]; return rating && !rating.steps ? (rating.load ?? 0) : null; };
const named = (wanted: LoadKind) => loaded.filter((item) => kind(item) === wanted);

describe("what weight to type", () => {
  it("is clear for every shared exercise with a weight, and short enough for a small phone", () => {
    expect(named("own").map(({ id }) => id)).toEqual([]);
    for (const item of library) {
      const label = loadLabel({ ...item, exerciseId: item.id });
      expect(label === null, item.id).toBe(item.loadType === "bodyweight");
      if (label) expect(label.short.length, item.id).toBeLessThanOrEqual(14);
    }
    expect(loadLabel({ exerciseId: "made-up", name: "My lift", loadType: "weight" })?.kind).toBe("own");
  });
  it("fits the equipment", () => {
    for (const item of loaded) {
      const needs = item.needs.join(" ");
      // With a choice of a bag or a kettlebell, one dumbbell would be unclear.
      const dumbbellsOnly = item.needs.includes("dumbbells");
      if (item.loadType === "weight" && item.id !== "farmer-carry" && item.id !== "deficit-push-up") expect(kind(item) === "one", item.id).toBe(dumbbellsOnly);
      if (kind(item) === "bar" || kind(item) === "plates") expect(needs, item.id).toMatch(/barbell|smith/);
      // The beginner weights in the rank tests have the same meaning, so none is lighter than a light bar.
      if (kind(item) === "bar") expect(Math.min(...BEGINNER[item.id]!), item.id).toBeGreaterThanOrEqual(8);
      if (kind(item) === "machine" || kind(item) === "side") expect(needs, item.id).not.toMatch(/dumbbells|barbell|backpack|kettlebell|smith/);
    }
  });
  it("means the same in the ranks", () => {
    for (const item of named("help")) expect(loadOf(item.id), item.id).toBe(-1);
    for (const item of named("optional")) expect(loadOf(item.id), item.id).toBe(0);
    for (const item of loaded.filter((one) => !["help", "optional"].includes(kind(one)!) && loadOf(one.id) !== null)) expect(loadOf(item.id), item.id).toBeGreaterThan(0);
    for (const id of ["weighted-pull-up", "backpack-push-up"]) expect(kind(library.find((item) => item.id === id)!)).toBe("added");
    // One end of the bar rests on the floor, so only the plates are typed and the ranks add the rest.
    const part = (id: string) => (RATINGS[id] as { bar?: number }).bar;
    expect(named("plates").map(({ id }) => id).sort()).toEqual(["landmine-press", "t-bar-row"]);
    expect(Object.keys(RATINGS).filter(part).sort()).toEqual(["landmine-press", "t-bar-row"]);
    // One of two dumbbells shows about as much as twice that number on a bar, never just the same number.
    for (const [one, bar] of [["dumbbell-bench-press", "barbell-bench-press"], ["incline-dumbbell-press", "incline-barbell-press"], ["standing-dumbbell-press", "barbell-overhead-press"], ["dumbbell-curl", "barbell-curl"], ["dumbbell-rdl", "barbell-rdl"], ["dumbbell-shrug", "barbell-shrug"], ["chest-supported-row", "barbell-row"], ["dumbbell-skull-crusher", "skull-crusher"]] as const) {
      const times = loadOf(one)! / loadOf(bar)!;
      expect(times, one).toBeGreaterThanOrEqual(1.9);
      expect(times, one).toBeLessThanOrEqual(2.5);
    }
    // One dumbbell in each hand counts double what the whole bag does.
    expect(loadOf("dumbbell-reverse-lunge")! / loadOf("backpack-reverse-lunge")!).toBe(2);
  });
});
