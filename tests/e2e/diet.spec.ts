import type { Page } from "@playwright/test";
import { expect, onboard, signUp, test } from "./helpers";

test.setTimeout(60_000);

const options = (page: Page) => page.locator("main [aria-expanded]");
const names = async (page: Page) => (await options(page).allInnerTexts()).map((text) => text.split("\n")[0]!);
const left = (page: Page) => page.getByRole("heading", { level: 2, name: /kcal (left of|over)/ });
/** The final number is there for screen readers at once, while the visible one is still moving. */
const amount = async (page: Page) => Number((await left(page).locator(".sr-only").first().textContent())!.replace(/\D/g, ""));
/** The screen changes before the save is done, so a reload has to wait for the reply. */
const saved = (page: Page, tap: () => Promise<void>) => Promise.all([page.waitForResponse((reply) => reply.request().method() === "POST" && reply.url().includes("/diet")), tap()]);
const logged = (page: Page, meal: string) => page.getByRole("button", { name: new RegExp(`^${meal} logged`) });
const undo = (page: Page) => page.getByRole("button", { name: "Undo" });

/** Later in the day an earlier meal waits behind one tap, so the test must work at any hour. */
async function openMeal(page: Page, meal: string) {
  const log = page.getByRole("button", { name: `Log ${meal.toLowerCase()}`, exact: true });
  await expect(left(page)).toBeVisible();
  if (!(await log.isVisible())) await page.getByRole("button", { name: new RegExp(`^${meal}( about .*)?$`) }).tap();
  await expect(log).toBeVisible();
  return log;
}
async function start(page: Page) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signUp(page);
  await onboard(page);
  await page.goto("/diet");
}

test("log breakfast in two taps, see lunch change, undo and change the portion", async ({ page }) => {
  await start(page);
  await openMeal(page, "Lunch");
  const before = await options(page).allInnerTexts();
  expect(before.length).toBeGreaterThanOrEqual(4);
  expect(before.length).toBeLessThanOrEqual(6);
  const full = await amount(page);

  await openMeal(page, "Breakfast");
  // Two taps: the option, then the button.
  await options(page).nth(1).tap();
  const [, chosen] = await names(page);
  await page.getByRole("button", { name: "Log breakfast" }).tap();
  await expect(logged(page, "Breakfast")).toContainText(chosen!);
  await expect.poll(() => amount(page)).toBeLessThan(full);
  const after = await amount(page);

  await openMeal(page, "Lunch");
  expect(await options(page).allInnerTexts()).not.toEqual(before);

  await undo(page).tap();
  await expect(logged(page, "Breakfast")).toHaveCount(0);
  await expect.poll(() => amount(page)).toBe(full);

  await openMeal(page, "Breakfast");
  await options(page).nth(1).tap();
  await page.getByRole("button", { name: "Log breakfast" }).tap();
  await expect.poll(() => amount(page)).toBe(after);
  await logged(page, "Breakfast").tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /^(Smaller|Larger) portion$/ }).and(page.locator(":enabled")).first().tap();
  await sheet.getByRole("button", { name: "Save change" }).tap();
  await expect(sheet).toHaveCount(0);
  await expect.poll(() => amount(page)).not.toBe(after);
  const kept = await amount(page);
  await page.reload();
  expect(await amount(page)).toBe(kept);
});

test("log a found food, one of your own, a skipped meal, a meal out and water", async ({ page }) => {
  await start(page);
  const full = await amount(page);
  await openMeal(page, "Breakfast");
  await page.getByRole("button", { name: "Log another food" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Search foods").fill("banana");
  await sheet.getByRole("button", { name: /^Banana/ }).first().tap();
  await sheet.getByRole("textbox", { name: "grams" }).fill("200");
  await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
  await expect(logged(page, "Breakfast")).toContainText("200 g Banana");

  await logged(page, "Breakfast").tap();
  await sheet.getByRole("button", { name: "Add another food" }).tap();
  await sheet.getByRole("button", { name: "Type my own" }).tap();
  await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
  await expect(sheet.getByText("Give it a name")).toBeVisible();
  await sheet.getByLabel("Name").fill("Corner shop bun");
  await sheet.getByLabel("Energy, kcal").fill("310");

  // A lost connection says so and keeps what was typed.
  await page.route("**/diet**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
  await expect(sheet.getByText("Not saved. Check your connection, then try again.")).toBeVisible();
  await expect(sheet.getByLabel("Name")).toHaveValue("Corner shop bun");
  await page.unroute("**/diet**");
  await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
  await expect(logged(page, "Breakfast")).toContainText("Corner shop bun");
  await expect.poll(() => amount(page)).toBeLessThan(full - 310);

  await openMeal(page, "Lunch");
  await page.getByRole("button", { name: "I skipped this" }).tap();
  await expect(page.getByRole("button", { name: /^Lunch Skipped/ })).toBeVisible();

  await openMeal(page, "Dinner");
  await page.getByRole("button", { name: "I ate out" }).tap();
  await sheet.getByText("Large", { exact: true }).tap();
  await sheet.getByRole("button", { name: "Log dinner" }).tap();
  await expect(logged(page, "Dinner")).toContainText("Ate out");

  for (const total of ["250 ml of", "500 ml of"]) {
    await saved(page, () => page.getByRole("button", { name: "Add 250 ml" }).tap());
    await expect(page.getByText(total)).toBeVisible();
  }
  await page.reload();
  await expect(page.getByText("500 ml of")).toBeVisible();
});

test("a meal you never want again stays away, and a favourite is kept", async ({ page }) => {
  await start(page);
  await openMeal(page, "Lunch");
  const [gone] = await names(page);
  await page.getByRole("button", { name: "Don't suggest again" }).tap();
  await expect(page.getByText(`${gone} won't be suggested again.`)).toBeVisible();
  await saved(page, () => page.getByRole("button", { name: "Favourite", exact: true }).tap());
  await expect(page.getByRole("button", { name: "Favourite", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await openMeal(page, "Lunch");
  const seen = await names(page);
  // Enough pages to go round the whole list for this meal more than once would take minutes, so ten sets are read.
  for (let set = 0; set < 10; set++) {
    const first = await options(page).first().innerText();
    await page.getByRole("button", { name: "Show other options" }).tap();
    await expect(options(page).first()).not.toHaveText(first, { useInnerText: true });
    seen.push(...(await names(page)));
  }
  expect(new Set(seen).size).toBeGreaterThan(8);
  expect(seen).not.toContain(gone);
});

test("someone with an allergy is never offered it, and is told when they search for it", async ({ page }) => {
  await start(page);
  // Bought for before the allergy was known, so the list has to say so later.
  await page.goto("/diet/meal/dahi-tikhari-roti");
  await page.getByRole("button", { name: "Add to shopping list" }).tap();
  await expect(page.getByRole("link", { name: "See the list" })).toBeVisible();
  await page.goto("/onboarding/food");
  await page.getByLabel("Milk", { exact: true }).check();
  await page.getByLabel("Wheat or gluten").check();
  await page.getByRole("button", { name: "Save" }).tap();
  await page.getByRole("link", { name: "See what changes" }).tap();
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page).toHaveURL(/\/settings$/);
  await page.goto("/diet");
  // The recipes behind every option of each meal, on two pages of suggestions.
  const recipes = new Set<string>();
  for (const meal of ["Breakfast", "Lunch", "Dinner"]) {
    await openMeal(page, meal);
    for (let index = 0; index < (await options(page).count()); index++) {
      if (index) await options(page).nth(index).tap();
      recipes.add((await page.getByRole("link", { name: "Recipe" }).getAttribute("href"))!);
    }
  }
  expect(recipes.size).toBeGreaterThan(5);
  for (const href of recipes) {
    const text = await (await page.request.get(href)).text();
    expect(text).toContain("Always check the label");
    expect(text).not.toContain("won&#x27;t be suggested to you");
    // The words on the page itself, so this doesn't lean on the app's own filter.
    await page.goto(href);
    await expect(page.getByRole("heading", { name: "Ingredients" })).toBeVisible();
    expect(await page.locator("main").innerText(), href).not.toMatch(/\b(paneer|ghee|whole wheat flour|semolina)\b/i);
  }
  const refused = page.getByText(/which you're allergic to/);
  await page.goto("/diet/shopping");
  await expect(refused.first()).toBeVisible();
  await page.goto("/diet/meal/appam-vegetable-stew");
  await expect(page.getByText("Start the day before")).toBeVisible();
  await page.goto("/diet");
  await openMeal(page, "Dinner");
  await page.getByRole("button", { name: "Log another food" }).tap();
  await page.getByLabel("Search foods").fill("paneer");
  await expect(refused.first()).toBeVisible();
});

test("the last meal leaves its Undo in view, correct yesterday, and shop for a recipe", async ({ page }) => {
  await start(page);
  // Nothing is ahead after dinner, so an earlier meal must not open and push the confirmation away.
  await (await openMeal(page, "Dinner")).tap();
  await expect(undo(page)).toBeInViewport();
  await expect(options(page)).toHaveCount(0);
  await undo(page).tap();
  await expect(options(page).first()).toBeVisible();

  await page.getByRole("link", { name: "Day before" }).tap();
  await expect(page.getByText(/^Yesterday, /)).toBeVisible();
  await expect(page.getByText(/kcal eaten of/)).toBeVisible();
  // Nothing was logged and the clock doesn't matter, so the first meal is open.
  await page.getByRole("button", { name: "Log breakfast" }).tap();
  await expect(logged(page, "Breakfast")).toBeVisible();
  await page.getByRole("link", { name: "Day after" }).tap();
  await expect(page.getByText(/^Today, /)).toBeVisible();
  await expect(logged(page, "Breakfast")).toHaveCount(0);

  await page.getByRole("link", { name: "Recipe" }).tap();
  await expect(page.getByRole("heading", { name: "Ingredients" })).toBeVisible();
  await page.getByRole("button", { name: "Add to shopping list" }).tap();
  await page.getByRole("link", { name: "See the list" }).tap();
  const boxes = page.getByRole("checkbox");
  await expect(boxes.first()).toBeVisible();
  const count = await boxes.count();
  await boxes.first().tap();
  await expect(page.getByRole("heading", { name: "Bought" })).toBeVisible();
  await expect(page.locator("input:checked")).toHaveCount(1);
  await page.getByRole("button", { name: "Remove what I bought" }).tap();
  await expect(boxes).toHaveCount(count - 1);
});

test("a weight far from the last one is checked before it is saved", async ({ page }) => {
  await start(page);
  const row = page.getByRole("button", { name: /^Weight/ });
  const before = await row.innerText();
  await row.tap();
  const field = page.getByRole("dialog").getByRole("textbox");
  await field.fill("158");
  await field.blur();
  await page.getByRole("button", { name: "Save weight" }).tap();
  await expect(page.getByText(/more than last time/)).toBeVisible();
  await page.getByRole("button", { name: "Change it" }).tap();
  await page.getByRole("button", { name: "Close" }).tap();
  expect(await row.innerText()).toBe(before);
  await row.tap();
  await page.getByRole("button", { name: "Save weight" }).tap();
  await expect(row).toContainText("logged today");
});
