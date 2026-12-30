/** Exercises with a live 3D figure. Small on purpose: every page with an exercise loads this, and only the figure loads the movements. */
export const LIVE = ["backpack-squat", "bodyweight-squat", "goblet-squat", "barbell-bench-press", "band-face-pull", "pull-up"] as const;
export type LiveId = (typeof LIVE)[number];
export const isLive = (id: string | undefined): id is LiveId => LIVE.some((one) => one === id);

/** Raise this whenever the model or its look changes, so phones fetch the new files. */
const VERSION = 9;
export const MODEL_FILES = [`/figures/model/body.json?v=${VERSION}`, `/figures/model/body.bin?v=${VERSION}`] as const;
/** The first moment of a movement, shown while the model loads. */
export const stillOf = (id: LiveId, dark: boolean) => `/figures/model/${id}${dark ? "-dark" : ""}.webp?v=${VERSION}`;
