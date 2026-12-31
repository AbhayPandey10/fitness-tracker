import type { Move } from "./moves";

/** Starts and stops like a person does: no jerk at either end. */
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Which way is the hard one. People lift faster than they lower, so the quicker way counts as the effort unless the movement says otherwise. */
export const effortOf = (move: Move) => (move.tempo ? (move.effort ?? (move.tempo[0] < move.tempo[2] ? "out" : "back")) : "both");

/** How far along a movement is at a moment, and how strongly its muscles glow, both from 0 to 1. */
export function moment(move: Move, seconds: number): { part: number; effort: number } {
  const steady = 0.7 + 0.1 * Math.sin(seconds * 1.7);
  if (!move.tempo) return { part: 0, effort: steady };
  const [out, hold, back, rest] = move.tempo;
  const phase = effortOf(move);
  const lifts = phase === "out";
  let t = seconds % (out + hold + back + rest);
  let part: number;
  let effort: number;
  if (t < out) { part = ease(t / out); effort = lifts ? 0.8 * ease(Math.min(1, t / out / 0.3)) + 0.2 * Math.sin((t / out) * Math.PI) : 0.35 * part; }
  else if ((t -= out) < hold) { part = 1; effort = lifts ? 0.8 : 0.35 + 0.45 * ease(t / hold); }
  else if ((t -= hold) < back) { part = 1 - ease(t / back); effort = lifts ? 0.8 * part : 0.8 + 0.2 * Math.sin((t / back) * Math.PI); }
  else { part = 0; effort = lifts ? 0 : 0.8 * (1 - ease(Math.min(1, (t - back) / Math.max(0.3, rest)))); }
  return { part, effort: phase === "both" ? steady : effort };
}
