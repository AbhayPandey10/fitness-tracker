import { describe, expect, it } from "vitest";
import { ahead, settle, type Touch } from "@/features/exercises/figure/ahead";

/** Shows a drag at 60 pictures a second, as the figure does, and returns each angle with where the finger really was. */
function follow(finger: (ms: number) => number, until: number) {
  const touches: [Touch, Touch, Touch] = [{ x: 0, at: 0 }, { x: 0, at: 0 }, { x: 0, at: 0 }];
  let guess = 0;
  return Array.from({ length: Math.ceil(until / 16.7) }, (_, i) => {
    const at = (i + 1) * 16.7;
    const x = finger(at);
    if (x !== touches[2].x) { touches.shift(); touches.push({ x, at }); guess = ahead(...touches); } else guess = settle(guess, at - touches[2].at);
    return { real: x, shown: x + guess, soon: finger(at + 25) };
  });
}
/** A hand starts and stops smoothly. */
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t ** 3 * (10 - 15 * t + 6 * t * t));

describe("guessing where the finger will be", () => {
  it("brings the figure closer to the finger during a drag", () => {
    const off = (key: "real" | "shown") => follow((ms) => 150 * smooth(ms / 600), 600).reduce((sum, one) => sum + Math.abs(one[key] - one.soon), 0);
    expect(off("shown")).toBeLessThan(off("real") * 0.7);
  });
  it.each([["left", -1], ["right", 1]])("hardly passes the end of a normal drag to the %s, and ends exactly there", (_, way) => {
    for (const long of [250, 400, 600, 1000]) {
      const pictures = follow((ms) => way * 150 * smooth(ms / long), long + 150);
      expect(Math.max(...pictures.map(({ shown }) => way * shown))).toBeLessThan(151.5);
      expect(pictures.at(-1)!.shown).toBe(way * 150);
    }
  });
  it("gives the guess back within five pictures when the finger stops dead", () => {
    const pictures = follow((ms) => 0.5 * Math.min(ms, 400), 520);
    expect(Math.max(...pictures.map(({ shown }) => shown))).toBeLessThanOrEqual(205);
    expect(pictures.at(-1)!.shown).toBe(200);
    expect(pictures.at(-3)!.shown).toBe(200);
  });
  it("never steps backwards while a trembling finger drags slowly", () => {
    // Up to 0.3 pixels of tremble on a drag of 1 pixel a picture.
    const pictures = follow((ms) => 0.06 * ms + 0.15 * Math.sin(ms * 1.7) + 0.15 * Math.sin(ms * 0.61), 1500);
    pictures.slice(1).forEach(({ shown }, i) => expect(shown).toBeGreaterThanOrEqual(pictures[i]!.shown));
  });
  it("guesses nothing when the finger turns back, or when there are too few pictures to judge", () => {
    expect(ahead({ x: 0, at: 0 }, { x: 10, at: 16 }, { x: 5, at: 32 })).toBe(0);
    expect(ahead({ x: 0, at: 0 }, { x: 10, at: 64 }, { x: 20, at: 128 })).toBe(0);
  });
  it("stays small whatever the timing", () => {
    expect(ahead({ x: 0, at: 5 }, { x: 50, at: 5 }, { x: 100, at: 5 })).toBeLessThanOrEqual(5);
  });
});
