import { NUTRIENTS, type Nutrients } from "./types";

/** Energy in whole kcal and grams to one place, so what is shown adds up. */
const tidy = (value: number, key: keyof Nutrients) => (key === "kcal" ? Math.round(value) : Math.round(value * 10) / 10);

export const build = (value: (key: keyof Nutrients) => number) => Object.fromEntries(NUTRIENTS.map((key) => [key, value(key)])) as Nutrients;
export const rounded = (nutrients: Nutrients) => build((key) => tidy(nutrients[key], key));
export const addUp = (list: Nutrients[]) => rounded(build((key) => list.reduce((sum, item) => sum + item[key], 0)));
/** Below zero when more was eaten than planned. */
export const takeAway = (from: Nutrients, eaten: Nutrients) => rounded(build((key) => from[key] - eaten[key]));
