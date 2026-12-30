import type { Allowed } from "./rules";

export const legs: Allowed = {
  "backpack-squat": { through: { limit: 0.4, why: "Fingertips press into the soft bag." } },
};
