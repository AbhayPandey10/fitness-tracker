import type { Move } from "../moves";

export const pull = {
  "pull-up": {
    poses: [
      { p: [0, 9.72, 0], th: 0, F: [0.8, 2.32, -3], G: [3.3, 21.4, 0], ax: [1, 0, 0], pn: [0, 0, 1], E: [1, -0.4, 0.2], nk: -6 },
      { p: [0, 16.0, -1.3], th: -10, F: [0.8, 8.6, -4.3], G: [3.3, 21.4, 0], ax: [1, 0, 0], pn: [0, 0, 1], E: [1, -1, 0.6], nk: -4 },
    ],
    tempo: [1.3, 0.4, 2, 0.6], camera: [150, 4], props: [{ kind: "pullup-bar" }],
  },
  "band-face-pull": {
    poses: [
      { p: [0, 9.32, 0], th: 0, F: [1.3, 0.65, 0], fp: 0, ft: 8, G: [0.9, 15, 6.78], thick: 0.1, pn: [0, -1, 0], E: [1, -0.3, 0], nk: 0 },
      { p: [0, 9.32, 0], th: 0, F: [1.3, 0.65, 0], fp: 0, ft: 8, G: [3.1, 17, 1.2], thick: 0.1, pn: [-0.4, 0, 1], E: [1, 0.7, -0.3], nk: 0 },
    ],
    tempo: [1.3, 0.6, 1.8, 0.3], hands: "straight", camera: [128, 12],
    props: [{ kind: "door", at: [0, 9.6], anchor: 16 }, { kind: "band", path: ["handL", [0, 16, 9.5], "handR"] }],
  },
} satisfies Record<string, Move>;
