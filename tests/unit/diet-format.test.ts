import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { listed, plainName, portionText, tidy } from "@/features/diet/format";
import { parseFoods } from "@/features/diet/parse";

const foods = parseFoods(readFileSync("prisma/data/foods.txt", "utf8"));

describe("food names in recipes and on the shopping list", () => {
  it.each([
    ["Garlic, raw", "Garlic"], ["Chicken breast, skinless, raw", "Chicken breast, skinless"], ["Rolled oats, dry", "Rolled oats"], ["Rice flour", "Rice flour"],
    ["Roti, cooked, no oil", "Roti, cooked, no oil"], ["Chickpeas, dry", "Chickpeas, dry"], ["Green peas, raw or frozen", "Green peas, raw or frozen"],
  ])("%s is shown as %s", (name, shown) => expect(plainName(name)).toBe(shown));

  it("never drops a word that matters for a diet or an allergy", () => {
    for (const { name } of foods) {
      const shown = plainName(name);
      expect(name.startsWith(shown), name).toBe(true);
      expect(["", ", raw", ", dry"], name).toContain(name.slice(shown.length));
    }
  });
  it("keeps every name different from the others", () => {
    expect(new Set(foods.map(({ name }) => plainName(name))).size).toBe(foods.length);
  });
});

describe("portions in words", () => {
  it.each([
    ["1 large plate", 1.25, "1¼ large plates"], ["1 large plate", 0.75, "¾ large plate"], ["1 very large bowl", 2, "2 very large bowls"], ["1 tall glass", 1.5, "1½ tall glasses"],
    ["1 toasted sandwich", 2, "2 toasted sandwiches"], ["5 pieces", 1.5, "7½ pieces"], ["1 large bowl of spiced curd and 2 rotis", 1.5, null], ["1 bowl", 1, "1 bowl"],
  ])("%s times %s", (text, scale, words) => expect(portionText(text, scale)).toBe(words));
});

it("lists meals the way people say them", () => {
  expect(listed(["Breakfast"])).toBe("Breakfast");
  expect(listed(["Breakfast", "lunch", "snack"])).toBe("Breakfast, lunch and snack");
});

it("keeps a decimal only for small amounts", () => {
  expect([0, 0.35, 8.7, 9.96, 31.4].map(tidy)).toEqual(["0", "0.4", "8.7", "10", "31"]);
});
