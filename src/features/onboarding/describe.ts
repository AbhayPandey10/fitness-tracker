import { EQUIPMENT, GROUP_NAMES, JOINTS } from "@/features/exercises/catalog";
import { DAY_NAMES, EXPERIENCE, GOALS } from "@/features/plan/options";
import { CUISINES, DIETS, LOCATIONS, PHYSIQUES } from "./options";
import { toInches, toLb, type Answers, type StepId } from "./steps";

const some = (names: string[], most = 3) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", "));

/** One line for each answer, as shown on the overview. */
export function describe(step: StepId, { you, shape, goal, level, week, place, limits, food, meals }: Answers): string {
  switch (step) {
    case "you": {
      const inches = Math.round(toInches(you.heightCm));
      return `${you.age} years, ${you.units === "IMPERIAL" ? `${Math.floor(inches / 12)} ft ${inches % 12} in, ${toLb(you.weightKg)} lb` : `${you.heightCm} cm, ${you.weightKg} kg`}`;
    }
    case "shape": return PHYSIQUES[shape.physique].name;
    case "goal": return some([GOALS[goal.goal].name, ...goal.priorityGroups.map((group) => GROUP_NAMES[group].toLowerCase())], 4);
    case "level": return EXPERIENCE[level.experience].name;
    case "week": return `${[...week.days].sort((a, b) => a - b).map((day) => DAY_NAMES[day - 1]!.slice(0, 3)).join(", ")}, ${week.minutes} min`;
    case "place": return some([LOCATIONS[place.location].name, ...[...new Set([...(place.location === "gym" ? [] : place.home), ...(place.location === "home" ? [] : place.gym)])].map((item) => EQUIPMENT[item].name.toLowerCase())]);
    case "limits": return some([...limits.limitations.map((joint) => JOINTS[joint]), ...(limits.avoid.length ? [`${limits.avoid.length} ${limits.avoid.length === 1 ? "exercise" : "exercises"} avoided`] : [])]) || "Nothing";
    case "food": return some([DIETS[food.dietType].name, ...(food.dietType === "vegan" ? [] : [food.eggs ? "eggs" : "no eggs", food.dairy ? "dairy" : "no dairy"]), ...(food.allergies.length ? [`${food.allergies.length} ${food.allergies.length === 1 ? "allergy" : "allergies"}`] : [])], 4);
    case "meals": return `${some(meals.cuisines.map((cuisine) => CUISINES[cuisine]), 2)}, ${meals.mealsPerDay} meals a day`;
  }
}
