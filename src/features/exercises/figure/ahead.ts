export type Touch = { x: number; at: number };
/** Milliseconds between reading the finger and the picture reaching the screen, at 60 pictures a second. More would overshoot. */
const DELAY = 25;
/** Also in pixels. A finger that stops dead is passed by this much for a moment, so it stays too small to notice. */
const MOST = 5;

/** How many pixels further a finger will be when the next picture shows, from its last three places. Nothing after a turn back, and less while it slows down. */
export function ahead(a: Touch, b: Touch, c: Touch) {
  const [first, second] = [Math.max(4, b.at - a.at), Math.max(4, c.at - b.at)];
  // Too few pictures to judge a speed from.
  if (Math.max(first, second) > 50) return 0;
  const [before, after] = [(b.x - a.x) / first, (c.x - b.x) / second];
  if (before * after <= 0) return 0;
  // Braking only: a finger that speeds up may stop at any moment.
  const braking = Math.max(0, (Math.abs(before) - Math.abs(after)) / ((first + second) / 2));
  const speed = Math.max(0, Math.abs(after) - (braking * second) / 2);
  const time = braking ? Math.min(DELAY, speed / braking) : DELAY;
  // A slow finger trembles more than it travels, so guessing would make the figure shimmer.
  const sure = Math.min(1, Math.max(0, (speed - 0.08) / 0.17));
  return Math.sign(after) * sure * Math.min(MOST, speed * time - (braking * time * time) / 2);
}
/** Gives a guess back once the finger rests, over a few pictures. `age` is the time since it last moved. */
export const settle = (guess: number, age: number) => (age < 24 ? guess : age > 60 || Math.abs(guess) < 0.5 ? 0 : guess / 2);
