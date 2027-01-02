import type { Units } from "@/lib/units";

const CM_PER_IN = 2.54;
const half = (value: number) => Math.round(value * 2) / 2;
/** Lengths are stored in cm. A tape is read to half a centimetre or half an inch at best. */
export const lengthShown = (cm: number, units: Units) => (units === "IMPERIAL" ? half(cm / CM_PER_IN) : Math.round(cm * 10) / 10);
export const lengthCm = (value: number, units: Units) => Math.round((units === "IMPERIAL" ? value * CM_PER_IN : value) * 10) / 10;
export const lengthUnit = (units: Units) => (units === "IMPERIAL" ? "in" : "cm");
