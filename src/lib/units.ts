export type Units = "METRIC" | "IMPERIAL";
const LB = 0.45359237;

/** Weights are always stored in kg. These two are the only places they are converted. */
export const toShown = (kg: number, units: Units) => (units === "IMPERIAL" ? Math.round((kg / LB) * 2) / 2 : Math.round(kg * 100) / 100);
export const toKg = (value: number, units: Units) => Math.round((units === "IMPERIAL" ? value * LB : value) * 100) / 100;
export const unitName = (units: Units) => (units === "IMPERIAL" ? "lb" : "kg");
