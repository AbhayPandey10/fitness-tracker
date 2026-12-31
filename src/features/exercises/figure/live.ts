/** Exercises with a live 3D figure. Small on purpose: every page with an exercise loads this, and only the figure loads the movements. */
export const LIVE = [
  "backpack-squat", "bodyweight-squat", "goblet-squat", "barbell-back-squat", "barbell-front-squat", "split-squat", "reverse-lunge",
  "dumbbell-reverse-lunge", "bulgarian-split-squat", "step-up", "leg-extension", "seated-leg-curl", "backpack-rdl", "dumbbell-rdl", "barbell-rdl",
  "deadlift", "glute-bridge", "single-leg-glute-bridge", "towel-hamstring-curl", "barbell-hip-thrust", "calf-raise", "single-leg-calf-raise",
  "barbell-bench-press", "close-grip-bench-press", "dumbbell-bench-press", "incline-dumbbell-press", "dumbbell-floor-press", "dumbbell-skull-crusher",
  "dumbbell-overhead-triceps", "band-overhead-triceps", "cable-pushdown", "push-up", "knee-push-up", "incline-push-up", "feet-raised-push-up",
  "archer-push-up", "close-grip-push-up", "band-push-up", "pike-push-up", "raised-pike-push-up", "barbell-overhead-press", "standing-dumbbell-press",
  "dumbbell-shoulder-press", "band-overhead-press", "dumbbell-lateral-raise", "band-lateral-raise", "cable-lateral-raise",
  "pull-up", "chin-up", "lat-pulldown", "kneeling-band-pulldown", "straight-arm-band-pulldown", "straight-arm-cable-pulldown", "cable-row",
  "barbell-row", "dumbbell-row", "backpack-row", "table-row", "rear-delt-fly", "band-pull-apart", "band-face-pull", "cable-face-pull",
  "dumbbell-curl", "hammer-curl", "barbell-curl", "cable-curl", "band-curl", "reverse-curl",
  "plank", "side-plank", "hollow-hold", "dead-bug", "reverse-crunch", "lying-leg-raise", "hanging-knee-raise", "hanging-leg-raise", "cable-crunch",
  "mountain-climber",
] as const;
export type LiveId = (typeof LIVE)[number];
export const isLive = (id: string | undefined): id is LiveId => LIVE.some((one) => one === id);

/** Raise one of these when those files change, so phones fetch the new ones. Apart, because new stills shouldn't cost everyone the large model again. */
const MODEL = 9;
const STILLS = 10;
export const MODEL_FILES = [`/figures/model/body.json?v=${MODEL}`, `/figures/model/body.bin?v=${MODEL}`] as const;
/** The first moment of a movement, shown while the model loads. */
export const stillOf = (id: LiveId, dark: boolean) => `/figures/model/${id}${dark ? "-dark" : ""}.webp?v=${STILLS}`;
