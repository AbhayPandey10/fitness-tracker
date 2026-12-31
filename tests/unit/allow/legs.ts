import type { Allowed } from "./rules";

export const legs: Allowed = {
  "backpack-squat": { through: { limit: 0.4, why: "Fingertips press into the soft bag." } },
  "barbell-front-squat": { wrist: { limit: 70, why: "The arms are crossed and the open hands rest on top of the bar, so they turn sideways to it." } },
};
