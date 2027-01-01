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
  // Just after a save, taps on the next meal are ignored on purpose.
  await page.waitForTimeout(800);
  if (!(await log.isVisible())) await page.getByRole("button", { name: new RegExp(`^${meal}( about .*)?$`) }).tap();
  await expect(log).toBeVisible();
  return log;
}
/** A double tap on a food must not log it, so Add is ignored for the first half second of a step. */
const settled = (page: Page) => page.waitForTimeout(600);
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

test.describe("with a lost connection", () => {
  // WebKit sends saves through the service worker, where a test cannot block them.
  test.use({ serviceWorkers: "block" });
  test("log a found food, one of your own, a skipped meal, a meal out and water", async ({ page }) => {
    await start(page);
    const full = await amount(page);
    await openMeal(page, "Breakfast");
    await page.getByRole("button", { name: "Show other options" }).tap();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Search foods").fill("banana");
    await sheet.getByRole("button", { name: /^Banana/ }).first().tap();
    await sheet.getByRole("textbox", { name: "grams" }).fill("200");
    await settled(page);
    await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
    await expect(logged(page, "Breakfast")).toContainText("200 g Banana");

    await logged(page, "Breakfast").tap();
    await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
    await sheet.getByRole("button", { name: "Type my own" }).tap();
    await settled(page);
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
    await page.getByRole("button", { name: /^(Other meal ideas|Back to the best matches)$/ }).tap();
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
  await page.getByRole("button", { name: "Show other options" }).tap();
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
  // An impossible weight is wrong, not a question.
  await field.fill("12");
  await field.blur();
  await page.getByRole("button", { name: "Save weight" }).tap();
  await expect(page.getByText("Enter 30 to 300 kg.")).toBeVisible();
  await expect(page.getByText(/than last time/)).toHaveCount(0);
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

test("two quick taps log one meal, never the next one too", async ({ page }) => {
  await start(page);
  await page.getByRole("link", { name: "Day before" }).tap();
  const meals = ["breakfast", "lunch", "snack", "dinner"];
  for (const [index, meal] of meals.entries()) {
    const button = page.getByRole("button", { name: `Log ${meal}`, exact: true });
    await expect(button).toBeVisible();
    await page.waitForTimeout(800);
    await button.scrollIntoViewIfNeeded();
    const box = (await button.boundingBox())!;
    const thumb = [box.x + box.width / 2, box.y + box.height / 2] as const;
    await page.touchscreen.tap(...thumb);
    await page.waitForTimeout(250);
    await page.touchscreen.tap(...thumb);
    await expect(undo(page)).toBeVisible();
    // Long enough for a wrong second save to show.
    await page.waitForTimeout(1200);
    const close = page.getByRole("button", { name: "Close", exact: true });
    if (await close.isVisible()) await close.tap();
    await expect(page.getByRole("button", { name: /^(Breakfast|Lunch|Snack|Dinner) (logged|Skipped)/ })).toHaveCount(index + 1);
  }
});

test("a meal out in thousands, corrected, removed and put back", async ({ page }) => {
  await start(page);
  await openMeal(page, "Dinner");
  await page.getByRole("button", { name: "I ate out" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("What was it?").fill("Thali");
  await sheet.getByLabel("kcal, if known").fill("9,999");
  await sheet.getByRole("button", { name: "Log dinner" }).tap();
  await expect(sheet.getByText("Enter 0 to 5,000")).toBeVisible();
  await sheet.getByLabel("kcal, if known").fill("1,200");
  await expect(sheet.getByText("Enter 0 to 5,000")).toHaveCount(0);
  await sheet.getByRole("button", { name: "Log dinner" }).tap();
  await expect(logged(page, "Dinner")).toContainText("1,200 kcal");

  await logged(page, "Dinner").tap();
  await sheet.getByRole("textbox", { name: "energy" }).fill("900");
  await sheet.getByRole("textbox", { name: "energy" }).blur();
  await sheet.getByRole("button", { name: "Save change" }).tap();
  await expect(logged(page, "Dinner")).toContainText("900 kcal");
  const full = await amount(page);

  await logged(page, "Dinner").tap();
  await sheet.getByRole("button", { name: "Remove" }).tap();
  await expect(page.getByText(/^Thali removed\.?$/)).toBeVisible();
  await expect.poll(() => amount(page)).toBe(full + 900);
  await undo(page).tap();
  await expect(logged(page, "Dinner")).toContainText("Thali");
  await expect.poll(() => amount(page)).toBe(full);
});

test("logging from a recipe comes back to the same day with Undo", async ({ page }) => {
  await start(page);
  await page.getByRole("link", { name: "Day before" }).tap();
  await expect(page.getByText(/^Yesterday, /)).toBeVisible();
  await page.getByRole("link", { name: "Recipe" }).tap();
  // The Diet screen has a button with the same name, so wait for the recipe.
  await expect(page.getByRole("heading", { name: "Ingredients" })).toBeVisible();
  await page.getByRole("button", { name: "Log breakfast" }).tap();
  await expect(undo(page)).toBeInViewport();
  await expect(page.getByText(/^Yesterday, /)).toBeVisible();
  await expect(logged(page, "Breakfast")).toBeVisible();
  // The recipe was replaced, so going back doesn't offer to log it a second time.
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Diet" })).toBeVisible();

  await logged(page, "Breakfast").tap();
  await page.getByRole("dialog").getByRole("link", { name: "Recipe" }).tap();
  await expect(page.getByRole("heading", { name: "Ingredients" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Diet" }).tap();
  await expect(page.getByText(/^Yesterday, /)).toBeVisible();
});

test("an app left open overnight moves on to the new day", async ({ page }) => {
  await start(page);
  const wake = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  const today = await page.evaluate(() => new Intl.DateTimeFormat("en-CA").format(new Date()));
  await page.goto(`/diet?day=${today}`);
  await expect(left(page)).toBeVisible();
  await wake();
  await expect(page).toHaveURL(/day=/);
  await page.clock.setFixedTime(Date.now() + 24 * 3_600_000);
  // A slow browser may not be listening yet, and one that has moved on ignores a second wake.
  await expect(async () => {
    await wake();
    await expect(page).toHaveURL(/\/diet$/, { timeout: 2000 });
  }).toPass();
});

test("the focus follows what changed", async ({ page }) => {
  await start(page);
  // At lunchtime lunch is open already, so another meal comes first.
  await openMeal(page, "Breakfast");
  await openMeal(page, "Lunch");
  await expect(page.getByRole("heading", { level: 2, name: "Lunch" })).toBeFocused();
  await page.getByRole("button", { name: "Show other options" }).tap();
  const search = page.getByLabel("Search foods");
  await expect(page.locator("[data-food]").first()).toBeVisible();
  // The list is for reading first, so the keyboard stays shut.
  await expect(search).not.toBeFocused();
  await search.fill("banana");
  await expect(page.getByText(/^\d+ foods? found$/)).toBeAttached();
  await page.getByRole("dialog").getByRole("button", { name: /^Banana/ }).first().tap();
  await expect(page.getByRole("heading", { level: 3, name: "Banana" })).toBeFocused();
  await page.getByRole("button", { name: "Close", exact: true }).tap();
  await page.getByRole("button", { name: "Don't suggest again" }).tap();
  await expect(page.getByText(/won't be suggested again/)).toBeVisible();
  await expect(undo(page)).toBeFocused();
  await page.getByRole("button", { name: "Log lunch" }).tap();
  await undo(page).tap();
  await expect(undo(page)).toHaveCount(0);
  await expect(page.locator("h2[data-next]")).toBeFocused();
});

const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));

test("other options is a list of everyday foods that leaves the page where it was", async ({ page }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  const button = page.getByRole("button", { name: "Show other options" });
  await button.scrollIntoViewIfNeeded();
  const at = await scrolled(page);
  expect(at).toBeGreaterThan(0);
  await button.tap();
  const sheet = page.getByRole("dialog");
  const rows = sheet.locator("[data-food]");
  await expect(rows.first()).toBeVisible();
  expect(await scrolled(page)).toBe(at);
  expect(await rows.count()).toBeGreaterThan(50);
  // Every food says how much it is and what is in it.
  for (const text of await rows.allInnerTexts()) expect(text.replace(/\s+/g, " ")).toMatch(/ [\d,]+ g [\d,]+ kcal [\d.]+ g protein [\d.]+ g carbs, [\d.]+ g fat$/);

  // A food far down the list, then back to the same place.
  const far = rows.nth(40);
  await far.scrollIntoViewIfNeeded();
  const words = (await far.innerText()).replace(/\s+/g, " ");
  const [, grams, kcal] = words.match(/ ([\d,]+) g ([\d,]+) kcal/)!;
  const list = await sheet.evaluate((element) => element.scrollTop);
  expect(list).toBeGreaterThan(200);
  await far.tap();
  await expect(sheet.getByRole("textbox", { name: "grams" })).toHaveValue(grams!);
  await expect(sheet.getByText(kcal!, { exact: true }).first()).toBeVisible();
  await sheet.getByRole("button", { name: "All foods" }).tap();
  await expect(far).toBeFocused();
  expect(Math.abs((await sheet.evaluate((element) => element.scrollTop)) - list)).toBeLessThanOrEqual(1);

  await sheet.getByRole("button", { name: "Fruit", exact: true }).tap();
  await expect(sheet.getByRole("heading", { level: 3 })).toHaveText(["Fruit"]);
  await sheet.getByRole("button", { name: /^Banana/ }).tap();
  await settled(page);
  await sheet.getByRole("button", { name: "Add to breakfast" }).tap();
  await expect(logged(page, "Breakfast")).toContainText("Banana");
});

test("new ideas and a hidden meal change in place", async ({ page }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  const swap = page.getByRole("button", { name: "Other meal ideas" });
  await swap.scrollIntoViewIfNeeded();
  const first = (await names(page))[0]!;
  let at = await scrolled(page);
  await swap.tap();
  await expect(options(page).first()).not.toContainText(first);
  // The page can only move if the new ideas made it too short to stay.
  const most = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  expect(Math.abs((await scrolled(page)) - Math.min(at, most))).toBeLessThanOrEqual(1);

  const hide = page.getByRole("button", { name: "Don't suggest again" });
  await hide.scrollIntoViewIfNeeded();
  at = await scrolled(page);
  await hide.tap();
  await expect(undo(page)).toBeInViewport();
  expect(Math.abs((await scrolled(page)) - at)).toBeLessThanOrEqual(1);
  await undo(page).tap();
  await expect(page.getByText(/won't be suggested again/)).toHaveCount(0);
  expect(Math.abs((await scrolled(page)) - at)).toBeLessThanOrEqual(1);
});

test("opening a meal is one smooth move with the tapped row held still", async ({ page, browserName }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const row = options(page).nth(2);
  await page.evaluate(() => scrollTo(0, 300));
  const seen = await row.evaluate((button) => new Promise<{ heights: number[]; drift: number; lengths: number[] }>((done) => {
    const part = button.closest<HTMLElement>("[data-part]")!;
    const start = part.getBoundingClientRect().top;
    const heights = [part.offsetHeight];
    let drift = 0;
    const began = performance.now();
    (button as HTMLElement).click();
    // Read at once, because a busy WebKit may not paint a single frame before the move is over.
    let lengths: number[] = [];
    queueMicrotask(() => { lengths = part.getAnimations({ subtree: true }).map((move) => Number(move.effect?.getTiming().duration)); });
    const look = () => {
      // After the page's own work for this frame, which is what gets painted.
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = () => {
        heights.push(part.offsetHeight);
        drift = Math.max(drift, Math.abs(part.getBoundingClientRect().top - start));
        if (performance.now() - began < 900) requestAnimationFrame(look);
        else done({ heights, drift, lengths });
      };
      port2.postMessage(null);
    };
    requestAnimationFrame(look);
  }));
  const [from, to] = [seen.heights[0]!, seen.heights.at(-1)!];
  expect(to).toBeGreaterThan(from + 100);
  expect(seen.lengths.some((length) => length >= 250)).toBe(true);
  if (browserName === "chromium") expect(seen.heights.filter((height) => height > from + 2 && height < to - 2).length).toBeGreaterThan(0);
  expect(seen.heights.every((height, index) => index === 0 || height >= seen.heights[index - 1]! - 1)).toBe(true);
  expect(seen.drift).toBeLessThan(3);
  // Nothing of the closed meal is left behind for a screen reader or the keyboard.
  await expect(page.getByRole("button", { name: "Log breakfast" })).toHaveCount(1);
  await expect(page.locator("[data-ghost]")).toHaveCount(0);
});

test("search results are still there after looking at one of them", async ({ page }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  // Short enough for the results to scroll.
  await page.setViewportSize({ width: 390, height: 520 });
  await page.getByRole("button", { name: "Show other options" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Search foods").fill("dal");
  await expect(sheet.getByText(/^\d+ foods found$/)).toBeAttached();
  const rows = sheet.locator("[data-food]");
  const before = await rows.allInnerTexts();
  expect(before.length).toBeGreaterThan(6);
  const row = rows.nth(6);
  await row.scrollIntoViewIfNeeded();
  const at = await sheet.evaluate((element) => element.scrollTop);
  expect(at).toBeGreaterThan(0);
  await row.tap();
  await expect(sheet.getByRole("textbox", { name: "grams" })).toBeVisible();
  await sheet.getByRole("button", { name: "All foods" }).tap();
  await expect(row).toBeFocused();
  expect(await rows.allInnerTexts()).toEqual(before);
  expect(Math.abs((await sheet.evaluate((element) => element.scrollTop)) - at)).toBeLessThanOrEqual(1);

  const own = sheet.getByRole("button", { name: "Type my own" });
  await own.tap();
  await expect(sheet.getByLabel("Name")).toHaveValue("dal");
  await sheet.getByRole("button", { name: "All foods" }).tap();
  await expect(own).toBeFocused();
});

test("hiding two meals in a row opens the next one each time, and Undo brings back the last", async ({ page }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  const [first, second, third] = await names(page);
  const hide = page.getByRole("button", { name: "Don't suggest again" });
  await hide.tap();
  await expect(page.getByText(`${first} won't be suggested again.`)).toBeVisible();
  await expect(options(page).first()).toHaveAttribute("aria-expanded", "true");
  expect((await names(page))[0]).toBe(second);
  await hide.tap();
  await expect(page.getByText(`${second} won't be suggested again.`)).toBeVisible();
  await expect(undo(page)).toHaveCount(1);
  await expect(undo(page)).toBeFocused();
  // The note stands where the meal was, and the one after it is open.
  await expect(page.locator("main ul > [data-part='0']").filter({ has: undo(page) })).toHaveCount(1);
  expect((await names(page))[0]).toBe(third);
  await expect(options(page).first()).toHaveAttribute("aria-expanded", "true");

  await undo(page).tap();
  await expect(page.getByText(/won't be suggested again/)).toHaveCount(0);
  expect((await names(page)).slice(0, 2)).toEqual([second, third]);
  await expect(options(page).first()).toHaveAttribute("aria-expanded", "true");
});

test("two quick taps on a food don't log it", async ({ page }) => {
  await start(page);
  await openMeal(page, "Breakfast");
  await page.getByRole("button", { name: "Show other options" }).tap();
  const sheet = page.getByRole("dialog");
  const row = sheet.locator("[data-food]").nth(20);
  await row.tap();
  const add = sheet.getByRole("button", { name: "Add to breakfast" });
  await expect(add).toBeVisible();
  const box = (await add.boundingBox())!;
  const thumb = [box.x + box.width / 2, box.y + box.height / 2] as const;
  await sheet.getByRole("button", { name: "All foods" }).tap();
  // The same food again, scrolled to where its Add button is going to be.
  await row.evaluate((element, y) => {
    const { top, height } = element.getBoundingClientRect();
    element.closest("dialog")!.scrollTop += top + height / 2 - y;
  }, thumb[1]);
  const under = () => page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest("button")?.textContent, thumb);
  expect(await under()).toBe(await row.textContent());
  await page.touchscreen.tap(...thumb);
  await page.waitForTimeout(250);
  await page.touchscreen.tap(...thumb);
  expect(await under()).toBe("Add to breakfast");
  // Long enough for a wrong save to show.
  await page.waitForTimeout(1200);
  await expect(add).toBeVisible();
  await expect(logged(page, "Breakfast")).toHaveCount(0);
  await add.tap();
  await expect(logged(page, "Breakfast")).toBeVisible();
});
