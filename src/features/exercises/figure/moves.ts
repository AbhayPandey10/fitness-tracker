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
  prop?: "backpack-chest";
};

/** Change the number whenever the model changes, so phones fetch the new one. */
export const MODEL_FILES = ["/figures/model/body.json?v=1", "/figures/model/body.bin?v=1"] as const;
/** The first moment of a movement, shown while the model loads. */
export const stillOf = (id: string, dark: boolean) => `/figures/model/${id}${dark ? "-dark" : ""}.webp`;

export const MOVES: Record<string, Move> = {
  "backpack-squat": {
    poses: [
      { p: [0, 9.32, 0], th: 0, F: [1.75, 0.65, 0], K: [0.32, 0, 1], fp: 0, H: [1.62, 11.5, 1.75], E: [0.28, -1, -0.35], pn: [-1, 0, 0], fd: [-0.1, 0.4, 1], open: 0.93, nk: 0 },
      { p: [0, 4.75, -2.7], th: 32, F: [1.75, 0.65, 0], K: [0.42, 0, 1], fp: 0, H: [1.62, 7.3, 1.45], E: [0.28, -1, -0.35], pn: [-1, 0, 0], fd: [-0.1, 0.15, 1], open: 0.93, nk: -20 },
    ],
    tempo: [1.9, 0.35, 1.25, 0.55], bend: 88, camera: [42, 7], prop: "backpack-chest",
  },
};
