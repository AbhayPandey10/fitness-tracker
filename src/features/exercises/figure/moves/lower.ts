import type { LiveId } from "../live";
import type { Move } from "../moves";

export const lower = {
  "backpack-squat": {
    poses: [
      { p: [0, 9.32, 0], th: 0, F: [1.75, 0.65, 0], K: [0.32, 0, 1], fp: 0, H: [1.62, 11.5, 1.75], E: [0.28, -1, -0.35], pn: [-1, 0, 0], fd: [-0.1, 0.4, 1], open: 0.93, nk: 0 },
      { p: [0, 4.75, -2.7], th: 32, F: [1.75, 0.65, 0], K: [0.42, 0, 1], fp: 0, H: [1.62, 7.3, 1.45], E: [0.28, -1, -0.35], pn: [-1, 0, 0], fd: [-0.1, 0.15, 1], open: 0.93, nk: -20 },
    ],
    tempo: [1.9, 0.35, 1.25, 0.55], bend: 88, camera: [60, 7], props: ["backpack-chest"],
  },
  "bodyweight-squat": {
    poses: [
      { p: [0, 9.32, 0], th: 0, F: [1.7, 0.65, 0], K: [0.35, 0, 1], fp: 0, ft: 12, H: [1.75, 13.95, 5.75], E: [1, -0.35, 0], pn: [0, -1, 0], fd: [-0.06, 0, 1], open: 1.2, nk: 0 },
      { p: [0, 4.35, -2.75], th: 30, F: [1.7, 0.65, 0], K: [0.42, 0, 1], fp: 0, ft: 12, H: [1.75, 8.6, 5.7], E: [1, -0.35, 0], pn: [0, -1, 0], fd: [-0.06, 0, 1], open: 1.2, nk: -24 },
    ],
    tempo: [1.6, 0.3, 1.15, 0.55], bend: 95, camera: [60, 2],
  },
} satisfies Partial<Record<LiveId, Move>>;
