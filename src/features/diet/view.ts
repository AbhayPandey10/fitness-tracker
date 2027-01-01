/** What the screens need to know, in one place. Types only, so nothing from the server reaches the phone. */
export type { CommonFood, CommonGroup, DayLog, DietDay, FoundFood, MealOption, MealView, ShoppingLine } from "./queries";
export type { RemovedLog, Reply } from "./actions";
import type { DietDay } from "./queries";
export type DaySlot = DietDay["slots"][number];
