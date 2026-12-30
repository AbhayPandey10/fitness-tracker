import { expect, onboard, signUp, test } from "./helpers";

test("answer the questions, get a plan, and open a workout", async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole("heading", { name: "Let's build your plan" })).toBeVisible();
  await onboard(page);
  await expect(page.getByText("48 workouts over 12 weeks")).toBeVisible();
  await expect(page.getByText("25 kg band is heavy")).toBeVisible();

  await page.getByRole("link", { name: "Browse the whole plan" }).tap();
  await expect(page.getByRole("heading", { name: "Week 1" })).toBeVisible();
  await page.getByRole("link", { name: "Build, weeks 5 to 8" }).tap();
  await expect(page.getByRole("heading", { name: "Week 5" })).toBeVisible();
  await page.getByRole("link", { name: /Chest, shoulders, triceps/ }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Chest, shoulders, triceps" })).toBeVisible();
  await page.locator("summary").first().tap();
  await expect(page.getByText("Works", { exact: true }).first()).toBeVisible();

  const saved = await (await page.request.get("/api/export")).json();
  expect(saved.diet).toMatchObject({ dietType: "vegetarian", eggs: false, dairy: true });
  expect(saved.measurements).toMatchObject([{ weightKg: 58 }]);
  expect(saved.plan.versions).toHaveLength(1);
});

test("progress is kept, and nobody can skip ahead", async ({ page }) => {
  await signUp(page);
  await page.goto("/onboarding/meals");
  await expect(page).toHaveURL(/\/you$/);
  await page.getByRole("button", { name: "Continue" }).tap();
  await expect(page.getByText("Enter your age")).toBeVisible();
  await expect(page.getByLabel("Age")).toBeFocused();
  await page.getByText("lb and feet").tap();
  await page.getByLabel("Age").fill("30");
  await page.getByLabel("Height").and(page.locator("[name=feet]")).fill("5");
  await page.locator("[name=inches]").fill("10");
  await page.locator("[name=weightLb]").fill("165");
  await page.getByLabel("Female").check();
  await page.getByRole("button", { name: "Continue" }).tap();
  await expect(page).toHaveURL(/\/shape$/);
  await page.getByRole("link", { name: "Finish later" }).tap();
  await expect(page.getByRole("heading", { name: "Nearly there" })).toBeVisible();
  await page.getByRole("link", { name: "Continue" }).tap();
  await expect(page).toHaveURL(/\/shape$/);
  await page.getByRole("link", { name: "Previous step" }).tap();
  await expect(page.locator("[name=weightLb]")).toHaveValue("165");
  await expect(page.locator("[name=inches]")).toHaveValue("10");
});

test("changing answers makes a new plan and keeps the old version", async ({ page }) => {
  await signUp(page);
  await onboard(page);
  await onboard(page);
  const saved = await (await page.request.get("/api/export")).json();
  expect(saved.plan.versions.map((version: { number: number }) => version.number).sort()).toEqual([1, 2]);
});

test("nobody can open someone else's workout", async ({ page, browser }) => {
  await signUp(page);
  await onboard(page);
  await page.goto("/today");
  const link = await page.getByRole("link", { name: "See the exercises" }).getAttribute("href");
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.44.3.2" } });
  const stranger = await context.newPage();
  await signUp(stranger);
  await stranger.goto(link!);
  await expect(stranger.getByRole("heading", { name: "Not found" })).toBeVisible();
  // Nothing of the workout may reach the page, visible or not.
  expect(await stranger.content()).not.toContain("backpack-squat");
  await expect(stranger.locator("summary")).toHaveCount(0);
  await context.close();
});
