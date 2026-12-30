import type { LiveId } from "./live";
import { core } from "./moves/core";
import { legs } from "./moves/legs";
import { pull } from "./moves/pull";
import { push } from "./moves/push";
import type { Thing } from "./props";
import type { Paths, Pose } from "./rig";

type Shared = {
  /** Degrees around the person, and above the floor. */
  camera: [around: number, above: number];
  /** What is held, stood on, lain on or pulled. */
  props?: Thing[];
  /** Every second repetition is the mirror image. The first pose must look the same both ways, because the switch happens there. */
  swap?: boolean;
};
/** How an exercise moves: its two end positions, the time each part takes, and where the camera stands. */
export type Motion = Shared & Paths & {
  poses: [Pose, Pose];
  /** Seconds: to the second pose, hold there, back again, hold at the start. */
  tempo: [out: number, hold: number, back: number, rest: number];
  /** Degrees the knees or elbows bend. Keeps straight legs from snapping as they unlock. */
  bend?: number;
};
/** An exercise that holds still, such as a plank. Only the breath moves. */
export type Hold = Shared & { poses: [Pose]; tempo?: undefined };
export type Move = Motion | Hold;

/** Every movement written so far. Type checks fail if an exercise in `LIVE` has none, but a movement may wait here before it goes live. */
export const MOVES = { ...legs, ...push, ...pull, ...core } satisfies Record<LiveId, Move>;
