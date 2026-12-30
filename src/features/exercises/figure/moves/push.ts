import type { Move } from "../moves";

export const push = {
  "barbell-bench-press": {
    poses: [
      { sh: [5.3, -4.57], th: -90, F: [2.4, 0.65, 4.4], K: [0.5, 1, 0.6], fp: 0, ft: 10, G: [3.1, 11.66, -4.4], ax: [1, 0, 0], pn: [0, 0, 1], E: [1, 0, 0.6], nk: 4 },
      { sh: [5.3, -4.57], th: -90, F: [2.4, 0.65, 4.4], K: [0.5, 1, 0.6], fp: 0, ft: 10, G: [3.1, 7.1, -2.6], ax: [1, 0, 0], pn: [0, 0, 1], E: [1, -1, 0.5], nk: 4 },
    ],
    tempo: [1.9, 0.3, 1.2, 0.5], hands: "straight", bow: [0, 0, 0.25], camera: [38, 26],
    props: [{ kind: "bench", at: [0, -2.4], height: 4.4 }, { kind: "barbell", load: "medium" }, { kind: "rack", at: [0, -4.4], hooks: 10.8, arms: 6.3 }],
  },
} satisfies Record<string, Move>;
