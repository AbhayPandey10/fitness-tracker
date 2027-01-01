/**
 * Reads a typed number. "1,200" is twelve hundred and "12,5" is twelve and a half, because phones show either sign as the comma.
 * Null when nothing was typed, NaN when it isn't a number.
 */
export function readNumber(text: string): number | null {
  const typed = text.trim();
  if (!typed) return null;
  // A number never groups its thousands after a leading zero, so 0,250 is a quarter.
  const grouped = /^0,/.test(typed) ? typed : typed.replace(/,(?=\d{3}(?!\d))/g, "");
  return Number(grouped.replace(",", "."));
}
