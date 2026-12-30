import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canDo, EQUIPMENT_IDS, MUSCLE_GROUPS, MUSCLES } from "@/features/exercises/catalog";
import { difficultyScore, difficultyTier, tierIndex, TIERS } from "@/features/exercises/difficulty";
import { parseExercises } from "@/features/exercises/parse";
import media from "../../prisma/data/media.json";

const library = ["upper", "lower"].flatMap((part) => parseExercises(readFileSync(`prisma/data/exercises-${part}.txt`, "utf8")));
const byId = new Map(library.map((exercise) => [exercise.id, exercise]));

describe("starter library", () => {
  it("has at least 200 exercises with unique ids and names", () => {
    expect(library.length).toBeGreaterThanOrEqual(200);
    expect(byId.size).toBe(library.length);
    expect(new Set(library.map((exercise) => exercise.name.toLowerCase())).size).toBe(library.length);
  });
  it("never uses one exercise's name as another's alternative name", () => {
    const names = new Map(library.map((exercise) => [exercise.name.toLowerCase(), exercise.id]));
    const clashes = library.flatMap((exercise) => exercise.aliases.filter((alias) => (names.get(alias.toLowerCase()) ?? exercise.id) !== exercise.id).map((alias) => `${exercise.id}: ${alias}`));
    expect(clashes).toEqual([]);
  });
  it("links every easier version to a real exercise that is easier and trains a shared muscle group", () => {
    const wrong = library.flatMap((exercise) => {
      if (!exercise.easierId) return [];
      const easier = byId.get(exercise.easierId);
      if (!easier) return [`${exercise.id}: no ${exercise.easierId}`];
      const groups = (muscles: string[]) => muscles.map((muscle) => MUSCLES[muscle as keyof typeof MUSCLES].group);
      const shares = groups(exercise.primary).some((group) => groups([...easier.primary, ...easier.secondary]).includes(group));
      const ordered = easier.score <= exercise.score;
      return shares && ordered ? [] : [`${exercise.id} ${exercise.score} after ${easier.id} ${easier.score}${shares ? "" : " (different muscles)"}`];
    });
    expect(wrong).toEqual([]);
  });
  it("covers every muscle group at home without equipment, with a band, and in a full gym", () => {
    const covered = (have: string[]) => MUSCLE_GROUPS.filter((group) => library.some((exercise) => canDo(exercise.needs, new Set(have)) && exercise.primary.some((muscle) => MUSCLES[muscle].group === group)));
    expect(covered(["band"])).toEqual([...MUSCLE_GROUPS]);
    expect(covered(EQUIPMENT_IDS)).toEqual([...MUSCLE_GROUPS]);
    expect(covered([]).length).toBeGreaterThanOrEqual(7);
  });
  it("has a figure file for every listed strip, and only for real exercises", () => {
    for (const id of Object.keys(media.strips)) {
      expect(byId.has(id), id).toBe(true);
      expect(existsSync(`public/figures/exercises/${id}.webp`), id).toBe(true);
    }
  });
  it("reports the row when an entry is wrong", () => {
    expect(() => parseExercises("bad | Bad | | elbow | | squat | | 1 1 1 1 | 8-12 | | 1 | | How | Mistake")).toThrow(/^bad: primary/);
    expect(() => parseExercises("bad | Bad | | quads | | squat | | 1 1 1 1 | lots | | 1 | | How | Mistake")).toThrow(/dose/);
  });
});

describe("difficulty tiers", () => {
  it("rates by the movement: a wall push-up is Iron and a one-arm push-up far higher", () => {
    const tier = (id: string) => byId.get(id)!.tier;
    expect(tier("wall-push-up")).toBe("iron");
    expect(tierIndex(tier("push-up"))).toBeGreaterThan(tierIndex("iron"));
    expect(tierIndex(tier("one-arm-push-up"))).toBeGreaterThanOrEqual(tierIndex("diamond"));
    expect(tierIndex(tier("pull-up"))).toBeGreaterThan(tierIndex(tier("push-up")));
  });
  it("covers the whole scale", () => {
    expect(difficultyScore({ strength: 0, skill: 0, stability: 0, mobility: 0 })).toBe(0);
    expect(difficultyTier({ strength: 5, skill: 5, stability: 5, mobility: 5 })).toBe("legendary");
    const counts = Object.fromEntries(TIERS.map((tier) => [tier, library.filter((exercise) => exercise.tier === tier).length]));
    for (const tier of TIERS.slice(0, 7)) expect(counts[tier], tier).toBeGreaterThan(0);
  });
});
