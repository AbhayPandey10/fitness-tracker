import type { LiveId } from "./live";
import { lower } from "./moves/lower";
import type { PropName } from "./props";
import type { Pose } from "./rig";

/** How an exercise moves: its two end positions, the time each part takes, and where the camera stands. */
export type Move = {
  poses: [Pose, Pose];
  /** Seconds: to the second pose, hold there, back again, hold at the start. */
  tempo: [number, number, number, number];
  /** Degrees the knees or elbows bend. Keeps straight legs from snapping as they unlock. */
  bend?: number;
  /** Degrees around the person, and above the floor. */
  camera: [number, number];
  /** Things held or stood on. */
  props?: PropName[];
};

/** Split like `prisma/data`. Type checks fail if an exercise in `LIVE` has no movement. */
export const MOVES: Record<LiveId, Move> = { ...lower };
