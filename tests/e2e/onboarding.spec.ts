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

test("change one answer mid-plan, see the effect, and keep every logged workout", async ({ page }) => {
  test.setTimeout(60_000);
  await signUp(page);
  await onboard(page);
  const read = async () => (await (await page.request.get("/api/export")).json());
  // Log one set, so there is progress to lose.
  await page.goto("/today");
  await page.getByRole("link", { name: "See the exercises" }).tap();
  await page.getByRole("link", { name: /Start workout|Do it today/ }).tap();
  // The page before also has a main button, so wait for the workout itself.
  const steps = page.getByRole("button", { name: /Exercise 1 of/ });
  await expect(steps).toBeVisible();
  await page.locator("main .pill").tap();
  await steps.tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await page.getByRole("button", { name: "Save workout" }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();
  const start = await read();

  // Food never touches the workouts.
  await page.goto("/settings");
  await page.getByRole("link", { name: "Goals, equipment and diet" }).tap();
  await page.getByRole("link", { name: /What you eat/ }).tap();
  await page.getByLabel("Peanuts").check();
  await page.getByRole("button", { name: "Save" }).tap();
  await page.getByRole("link", { name: "See what changes" }).tap();
  await expect(page.getByRole("heading", { name: "Your workouts stay the same" })).toBeVisible();
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page).toHaveURL(/\/settings$/);
  const fed = await read();
  expect(fed.diet.allergies).toEqual(["peanut"]);
  expect(fed.plan.versions).toHaveLength(1);

  // Changing your mind leaves everything alone.
  await page.goto("/onboarding");
  await page.getByRole("link", { name: /Your training week/ }).tap();
  await page.getByLabel("20 min").check();
  await page.getByRole("button", { name: "Save" }).tap();
  await expect(page.getByText("Changed", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "See what changes" }).tap();
  await expect(page.getByText(/shortened to fit 20 minutes/)).toBeVisible();
  await page.getByRole("button", { name: "Keep my old answers" }).tap();
  await expect(page).toHaveURL(/\/settings$/);
  expect((await read()).plan.versions).toHaveLength(1);

  // Losing equipment only changes what no longer fits.
  await page.goto("/onboarding");
  await page.getByRole("link", { name: /Where you train/ }).tap();
  await page.locator("[name=home]").and(page.getByLabel("Backpack to load")).uncheck();
  await page.getByRole("button", { name: "Save" }).tap();
  await page.getByRole("link", { name: "See what changes" }).tap();
  await expect(page.getByText(/^Backpack .* (becomes|is left out)/).first()).toBeVisible();
  await page.getByRole("button", { name: "Apply to my plan" }).tap();
  await expect(page).toHaveURL(/\/plan$/);
  const end = await read();
  expect(end.workouts).toEqual(start.workouts);
  expect(end.plan.versions.map((version: { number: number }) => version.number).sort()).toEqual([1, 2]);
  const now = end.plan.versions.find((version: { number: number }) => version.number === 2);
  expect(now.startsOn).toBe(start.plan.versions[0].startsOn);
  const logged = start.workouts[0].plannedKey;
  for (const workout of now.workouts) for (const { exerciseId } of workout.exercises) if (workout.key !== logged) expect(exerciseId).not.toContain("backpack");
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
