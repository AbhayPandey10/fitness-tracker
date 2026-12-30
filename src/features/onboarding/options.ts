/** Choices that only describe the person. Plan choices are in features/plan/options. */
export const PHYSIQUES = {
  slim: { name: "Slim" },
  slim_belly: { name: "Slim with belly fat" },
  average: { name: "Average" },
  heavier: { name: "Heavier" },
  muscular: { name: "Muscular" },
} as const;
export const ACTIVITY = {
  sitting: { name: "Mostly sitting", hint: "Desk work or studying, little walking" },
  light: { name: "Lightly active", hint: "On your feet some of the day" },
  active: { name: "Active", hint: "Walking or standing most of the day" },
  very_active: { name: "Very active", hint: "Physical job or daily sport" },
} as const;
export const LOCATIONS = { home: { name: "At home" }, gym: { name: "At a gym" }, both: { name: "Both" } } as const;
export const DIETS = {
  everything: { name: "Everything" },
  pescatarian: { name: "Pescatarian", hint: "Fish, no meat" },
  vegetarian: { name: "Vegetarian", hint: "No meat or fish. Eggs and dairy are asked below" },
  vegan: { name: "Vegan", hint: "Nothing from animals" },
} as const;
export const ALLERGIES = {
  milk: "Milk", egg: "Eggs", peanut: "Peanuts", tree_nut: "Tree nuts", soy: "Soya", gluten: "Wheat or gluten",
  sesame: "Sesame", fish: "Fish", shellfish: "Shellfish", mustard: "Mustard",
} as const;
export const CUISINES = {
  north_indian: "North Indian", south_indian: "South Indian", mediterranean: "Mediterranean", italian: "Italian", mexican: "Mexican",
  east_asian: "East Asian", middle_eastern: "Middle Eastern", western: "American and European",
} as const;
export const BUDGETS = { low: { name: "Low" }, medium: { name: "Medium" }, high: { name: "Flexible" } } as const;
export const COOKING_MINUTES = [10, 20, 30, 45, 60] as const;
