/** Checks a movement may be excused from, or given another limit for. */
export type Rule =
  /** How far skin may sink into the floor (0.15). */
  | "floor"
  /** How far above the floor a foot or knee stays while it travels, away from the two poses (0.15). */
  | "travel"
  /** How far the middle of a band, cable or rope may be under the skin (0.05). It may lie on the body. */
  | "strand"
  /** How far skin may sink into equipment (0.35). Padding and flesh give a little. */
  | "through"
  /** How far a bench, seat, chair or step may be from the body (0.2). */
  | "gap"
  /** How far a joint may move in one fortieth of the way (0.6). */
  | "speed"
  /** How close wrists, elbows and knees may come to the line from hips to neck (0.9). */
  | "trunk"
  /** Degrees between the forearm and a closed hand (45). */
  | "wrist"
  /** Degrees between a held bar and the hand around it (20). */
  | "square"
  /** Knees bend forwards, and elbows as the pose says. The limit is not used. */
  | "joints";
/** By exercise. Each needs a limit that still catches mistakes, and the reason it is right for this movement. */
export type Allowed = Record<string, Partial<Record<Rule, { limit: number; why: string }>>>;
