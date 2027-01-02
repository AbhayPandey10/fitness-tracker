import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, firstWorkout, onboard, signUp, test, trainedBefore } from "./helpers";

const accessible = async (page: Page, name: string) => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
  expect(await page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth) - screen.width), name).toBeLessThanOrEqual(0);
};
const ranked = /(Iron|Bronze|Silver|Gold|Platinum|Diamond|Master) I{1,3}\b/;

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await signUp(page);
  await onboard(page);
});

test("a muscle is unranked until three workouts, then shows its rank, why, and one next step", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  await page.goto("/progress/ranks");
  await expect(page.getByRole("heading", { level: 1, name: "Your rank" })).toBeVisible();
  await expect(page.locator("summary").filter({ hasText: "Unranked" })).toHaveCount(11);
  await trainedBefore(page, bundle, 9);
  await trainedBefore(page, bundle, 6);
  await page.reload();
  await expect(page.locator("summary").filter({ hasText: ranked })).toHaveCount(0);
  await expect(page.getByText("1 more workout", { exact: true }).first()).toBeVisible();
  await trainedBefore(page, bundle, 3);
  await page.reload();
  const row = page.locator("details").filter({ has: page.locator("summary", { hasText: ranked }) }).first();
  await row.locator("summary").tap();
  await expect(row.getByRole("heading", { name: "What it comes from" })).toBeVisible();
  await expect(row.getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("img", { name: /^Your ranks on the body, front and back\. (?!No muscle)/ })).toBeVisible();
  await accessible(page, "ranks");
});

test("the workout that earns a rank shows it once after saving, never during a set", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { path, bundle } = await firstWorkout(page);
  await trainedBefore(page, bundle, 6);
  await trainedBefore(page, bundle, 3);
  await page.goto(path);
  await page.getByRole("button", { name: /^Finish set|^Start/ }).tap();
  await expect(page.getByText(/rank/i)).toHaveCount(0);
  await page.getByRole("button", { name: /^Exercise \d+ of/ }).tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await page.getByRole("button", { name: "Save workout" }).tap();
  const moment = page.getByRole("region", { name: "Your rank" });
  await expect(moment.getByRole("heading", { name: ranked })).toBeVisible();
  await expect(moment.getByText("Your first rank here.")).toBeVisible();
  await accessible(page, "rank up");
  await page.getByRole("button", { name: "Done" }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();
});

test("the rank is small on Progress and on an exercise, and never mixed up with difficulty", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  for (const days of [9, 6, 3]) await trainedBefore(page, bundle, days);
  await page.goto("/progress");
  await page.getByRole("link", { name: "Your rank" }).tap();
  await expect(page).toHaveURL(/\/progress\/ranks$/);
  await page.goto("/exercises/push-up");
  await expect(page.getByTitle(/^Difficulty \d of 8$/).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^Your chest rank/ })).toBeVisible();
});

test("pause ranks for an illness and end it again", async ({ page }) => {
  await page.goto("/progress/ranks");
  const card = page.getByRole("region", { name: "Need a break?" });
  await card.getByRole("button", { name: "Pause" }).tap();
  const sheet = page.locator("dialog[open]");
  await sheet.getByText("Injury").tap();
  await accessible(page, "pause");
  await sheet.getByRole("button", { name: "Start the pause" }).tap();
  const paused = page.getByRole("region", { name: "Paused" });
  await expect(paused.getByText(/^Injury, since /)).toBeVisible();
  await paused.getByRole("button", { name: "End the pause" }).tap();
  await expect(card).toBeVisible();
});

test("the player says which weight to type", async ({ page }) => {
  const { path, bundle } = await firstWorkout(page);
  const item = bundle.exercises.find(({ loadType }) => loadType === "band")!;
  await page.goto(path);
  await page.getByRole("button", { name: /^Exercise 1 of/ }).tap();
  await page.locator("dialog[open]").getByRole("button", { name: new RegExp(item.name) }).tap();
  await expect(page.getByText(/^kg, on the band/)).toBeVisible();
});
