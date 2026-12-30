/** Finding exercises by any of their names, and spotting ones that are already in the library. */
type Named = { name: string; aliases: string[] };
const SHORT: Record<string, string> = { db: "dumbbell", bb: "barbell", kb: "kettlebell", rdl: "romanian deadlift", ohp: "overhead press", pushup: "push up", pullup: "pull up", situp: "sit up", chinup: "chin up", stepup: "step up", pulldown: "pull down", bw: "bodyweight" };

/** "DB Lateral-Raises" and "dumbbell lateral raise" become the same words. */
export function wordsOf(text: string) {
  return text.toLowerCase().replace(/['’]/g, "").split(/[^a-z0-9]+/).filter(Boolean)
    .map((word) => (word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.replace(/(ch|sh|x)es$/, "$1").replace(/s$/, "") : word))
    .flatMap((word) => (SHORT[word] ?? word).split(" "));
}

/** Every word must start a word of one of the names, so results stay while someone is still typing. */
export function matches(query: string, exercise: Named) {
  const wanted = wordsOf(query);
  const have = [exercise.name, ...exercise.aliases].flatMap(wordsOf);
  return wanted.every((word) => have.some((other) => other.startsWith(word)));
}

export function searchExercises<T extends Named>(query: string, list: readonly T[]): T[] {
  const wanted = wordsOf(query).join(" ");
  if (!wanted) return [...list];
  const rank = (exercise: T) => { const name = wordsOf(exercise.name).join(" "); return name === wanted ? 0 : name.startsWith(wanted) ? 1 : name.includes(wanted) ? 2 : 3; };
  return list.filter((exercise) => matches(query, exercise)).sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length);
}

const key = (text: string) => [...new Set(wordsOf(text))].sort().join(" ");
/** The same exercise under any name, whatever the word order. */
export const sameExercise = <T extends Named>(name: string, list: readonly T[]) => (key(name) ? list.find((exercise) => [exercise.name, ...exercise.aliases].some((other) => key(other) === key(name))) : undefined);

/** Likely matches to show before someone adds a duplicate. */
export function similarExercises<T extends Named>(name: string, list: readonly T[], count = 3): T[] {
  const wanted = new Set(wordsOf(name));
  if (wanted.size === 0) return [];
  const score = (exercise: T) => Math.max(...[exercise.name, ...exercise.aliases].map((other) => { const words = new Set(wordsOf(other)); const shared = [...wanted].filter((word) => words.has(word)).length; return shared / (wanted.size + words.size - shared); }));
  return list.map((exercise) => ({ exercise, value: score(exercise) })).filter(({ value }) => value >= 0.5).sort((a, b) => b.value - a.value).slice(0, count).map(({ exercise }) => exercise);
}
