/** "Tomatoes" and "tomato" are the same word to a person, and so are "cookies" and "cookie". */
function singular(word: string) {
  if (word.length < 4) return word;
  if (/ies?$/.test(word)) return word.replace(/ies?$/, "y");
  if (/(oes|ches|shes|sses|xes)$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") && !/(ss|us)$/.test(word) ? word.slice(0, -1) : word;
}
const known = new Map<string, string>();
/** Lower-case words without accents or plurals, with a space on both sides so whole words can be found. */
export function wordsOf(text: string) {
  let words = known.get(text);
  if (words === undefined) {
    const plain = text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    words = ` ${(plain.match(/[\p{L}\p{N}]+/gu) ?? []).map(singular).join(" ")} `;
    // Never let the memory grow without end.
    if (known.size > 20_000) known.clear();
    known.set(text, words);
  }
  return words;
}
/** Whether `phrase` appears in `text` as whole words, in the same order. */
export const mentions = (text: string, phrase: string) => wordsOf(phrase).trim() !== "" && wordsOf(text).includes(wordsOf(phrase));
