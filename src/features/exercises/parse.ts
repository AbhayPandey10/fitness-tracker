import { loadTypeOf } from "./catalog";
import { difficultyScore, difficultyTier } from "./difficulty";
import { exerciseSchema } from "./schema";

const list = (cell: string, separator = ",") => cell.split(separator).map((part) => part.trim()).filter(Boolean);

/** Reads the starter tables in prisma/data. Throws with the row's id, so a bad row never reaches the database. */
export function parseExercises(text: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim() && !line.startsWith("#"))
    .map((line) => {
      const cells = line.split("|").map((cell) => cell.trim());
      const [id = "", name, aliases = "", primary = "", secondary = "", pattern, needs = "", scores = "", dose = "", joints = "", staple, easierId, instructions, mistakes = ""] = cells;
      const match = /^(\d+)-(\d+)(s?)(\/side)?$/.exec(dose);
      if (cells.length !== 14 || !match) throw new Error(`${id}: ${match ? `${cells.length} cells instead of 14` : `can't read the dose "${dose}"`}`);
      const [strength, skill, stability, mobility] = scores.split(" ").map(Number);
      const result = exerciseSchema.safeParse({
        name, aliases: list(aliases), primary: list(primary), secondary: list(secondary), pattern, needs: list(needs), strength, skill, stability, mobility,
        low: Number(match[1]), high: Number(match[2]), timed: Boolean(match[3]), perSide: Boolean(match[4]), joints: list(joints), instructions, mistakes: list(mistakes, ";"),
      });
      if (!result.success) throw new Error(`${id}: ${result.error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}`);
      return { id, ...result.data, ...derive(result.data), staple: Number(staple), easierId: easierId || null };
    });
}

/** Values worked out from the entry, never typed in by hand. */
export function derive(exercise: { needs: string[]; strength: number; skill: number; stability: number; mobility: number }) {
  return { loadType: loadTypeOf(exercise.needs), score: difficultyScore(exercise), tier: difficultyTier(exercise) };
}
export type StarterExercise = ReturnType<typeof parseExercises>[number];
