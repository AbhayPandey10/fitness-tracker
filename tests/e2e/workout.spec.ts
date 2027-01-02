import type { Page } from "@playwright/test";
import { isLive, stillOf, type LiveId } from "@/features/exercises/figure/live";
import { expect, firstWorkout, onboard, signUp, test } from "./helpers";

const main = (page: Page) => page.locator("main section > .pill");

/** Opens the first planned workout, whatever day the tests run on. */
async function openFirst(page: Page) {
  await page.goto("/today");
  await page.getByRole("link", { name: "See the exercises" }).tap();
  await page.getByRole("link", { name: /Start workout|Do it today/ }).tap();
  await expect(page.getByRole("button", { name: /Exercise 1 of/ })).toBeVisible();
}

/** Presses the main button until the workout can be finished. */
async function doEverything(page: Page) {
  for (let guard = 0; guard < 80; guard++) {
    const label = await main(page).innerText();
    if (label === "Finish workout") return;
    await main(page).tap();
    await expect(main(page)).not.toHaveText(label);
  }
  throw new Error("The workout never ended");
}

test.beforeEach(async ({ page }) => {
  await signUp(page);
  await onboard(page);
});

test("do a whole workout, see it in history, and correct a set", async ({ page }) => {
  test.setTimeout(60_000);
  // Which exercise comes first depends on the day, and this needs one with a weight.
  const { path, bundle } = await firstWorkout(page);
  const item = bundle.exercises.find(({ loadType, timed }) => loadType !== "bodyweight" && !timed)!;
  await page.goto(path);
  await page.getByRole("button", { name: /Exercise 1 of/ }).tap();
  await page.locator("dialog[open]").getByRole("button", { name: new RegExp(item.name) }).tap();
  const reps = page.getByRole("textbox", { name: "reps" });
  await page.getByRole("button", { name: "More reps" }).tap();
  const wanted = await reps.inputValue();
  await page.getByRole("textbox", { name: "weight" }).fill("8.5");
  await main(page).tap();
  await expect(page.getByRole("button", { name: /Rest, \d+ seconds left/ })).toBeVisible();
  await expect(page.getByText(`8.5 kg × ${wanted}`)).toBeVisible();
  await page.getByRole("button", { name: "Hard", exact: true }).tap();
  await expect(page.getByRole("button", { name: "Hard", exact: true })).toHaveAttribute("aria-pressed", "true");
  // The next set starts from the numbers just used.
  await expect(reps).toHaveValue(wanted);
  await doEverything(page);
  await main(page).tap();
  await expect(page.getByRole("heading", { name: "All done" })).toBeVisible();
  await page.getByLabel("Notes").fill("Felt good");
  await page.getByRole("button", { name: "Save workout" }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();

  await page.getByRole("link", { name: "Progress" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Progress" })).toBeVisible();
  await page.getByRole("link", { name: /Legs|Back|Chest|Shoulders/ }).first().tap();
  await expect(page.getByText("Completed.")).toBeVisible();
  await expect(page.getByLabel("Notes")).toHaveValue("Felt good");
  await page.getByRole("button", { name: `Edit ${item.name}` }).tap();
  await page.getByLabel("Set 1 reps").fill("7");
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page.getByText("Workout updated.")).toBeVisible();
  await expect(page.getByText("8.5 kg × 7")).toBeVisible();

  const saved = await (await page.request.get("/api/export")).json();
  expect(saved.workouts).toHaveLength(1);
  expect(saved.workouts[0]).toMatchObject({ status: "completed", notes: "Felt good" });
  expect(saved.workouts[0].exercises.find((done: { exerciseId: string }) => done.exerciseId === item.exerciseId).sets[0]).toMatchObject({ amount: 7, loadKg: 8.5, inReserve: 2 });
});

test("a workout survives a reload and can be finished early", async ({ page }) => {
  await openFirst(page);
  await main(page).tap();
  await expect(main(page)).toHaveText(/set 2/);
  await page.reload();
  await expect(main(page)).toHaveText(/set 2/);
  await expect(page.getByRole("button", { name: /Rest, / })).toBeVisible();
  await page.getByRole("link", { name: /Leave workout/ }).tap();
  await expect(page.getByRole("link", { name: "Continue workout" })).toBeVisible();
  await page.getByRole("link", { name: "Continue workout" }).tap();
  await page.getByRole("button", { name: /Exercise 1 of/ }).tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await expect(page.getByRole("heading", { name: /^1 of \d+ sets$/ })).toBeVisible();
  await page.getByRole("button", { name: "Save workout" }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();
});

test("swap an exercise for good, then undo it", async ({ page }) => {
  await openFirst(page);
  const before = await page.getByRole("heading", { level: 1 }).innerText();
  await page.getByRole("button", { name: "Swap this exercise" }).tap();
  await page.locator("dialog[open] li button").first().tap();
  await page.getByRole("button", { name: "Use it from now on" }).tap();
  await expect(page.getByText("Your later workouts are updated too.")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(before);
  await page.goto("/plan");
  await expect(page.getByText(`instead of ${before}`)).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).tap();
  await expect(page.getByText("Your plan is back to how it was.")).toBeVisible();
});

test("move and skip workouts without changing the rest", async ({ page }) => {
  await page.goto("/plan?week=2");
  const rows = page.locator("main section.card a[href^='/plan/']");
  await expect(rows).toHaveCount(4);
  await rows.first().tap();
  await page.getByRole("button", { name: "Move or skip" }).tap();
  await page.locator("dialog[open] .grid button").first().tap();
  await expect(page.getByText(/^Moved to/)).toBeVisible();
  await page.getByRole("button", { name: "Move or skip" }).tap();
  await page.getByRole("button", { name: "Skip this workout" }).tap();
  await expect(page.getByRole("button", { name: "Do it after all" })).toBeVisible();
  await page.goto("/plan?week=2");
  await expect(rows).toHaveCount(3);
});

test("today's workout opens, logs and finishes without a connection, then syncs", async ({ page, context, browserName }) => {
  test.skip(browserName === "webkit", "Playwright cannot take WebKit offline with a service worker");
  await page.goto("/today");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(async () => !!(await caches.match("/workout")) && (await indexedDB.databases()).length > 0)).toBe(true);
  await page.waitForLoadState("networkidle");
  // The swaps have to show their figures without a connection too.
  const { bundle: { exercises } } = await firstWorkout(page);
  const swaps: string[] = exercises.flatMap((item: { swaps: { exerciseId: string }[] }) => item.swaps.map((swap) => swap.exerciseId)).filter(isLive);
  expect(swaps.length).toBeGreaterThan(0);
  for (const id of swaps) await expect.poll(() => page.evaluate(async (path) => !!(await caches.match(path)), stillOf(id as LiveId, false)), { message: id }).toBe(true);
  await context.setOffline(true);
  await page.goto("/today");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await page.getByRole("link", { name: /^Open / }).tap();
  await expect(page.getByRole("button", { name: /Exercise 1 of/ })).toBeVisible();
  await main(page).tap();
  await expect(main(page)).toHaveText(/set 2/);
  await page.reload();
  await expect(main(page)).toHaveText(/set 2/);
  await page.getByRole("button", { name: /Exercise 1 of/ }).tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await page.getByRole("button", { name: "Save workout" }).tap();
  await expect(page.getByRole("heading", { name: "Saved on this phone" })).toBeVisible();
  await context.setOffline(false);
  await page.goto("/today");
  await expect.poll(async () => (await (await page.request.get("/api/export")).json()).workouts.length).toBe(1);
  await expect.poll(() => page.evaluate(() => new Promise((resolve) => { const open = indexedDB.open("fitness"); open.onsuccess = () => { const all = open.result.transaction("sessions").objectStore("sessions").count(); all.onsuccess = () => resolve(all.result); }; }))).toBe(0);
});

test("one person's workout cannot be read, changed or deleted by another, and signing out clears the phone", async ({ page, browser }) => {
  await openFirst(page);
  await main(page).tap();
  await expect(main(page)).toHaveText(/set 2/);
  await expect.poll(async () => (await (await page.request.get("/api/export")).json()).workouts.length).toBe(1);
  const mine = (await (await page.request.get("/api/export")).json()).workouts[0];
  const key = new URL(page.url()).searchParams.get("key");

  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.44.3.9" } });
  const stranger = await context.newPage();
  await signUp(stranger);
  expect((await stranger.request.get(`/api/workouts/plan/${key}`)).status()).toBe(404);
  await stranger.request.delete(`/api/workouts/${mine.id}`);
  expect((await stranger.request.put(`/api/workouts/${mine.id}`, { data: {} })).status()).toBe(409);
  await stranger.goto(`/log/${mine.id}`);
  await expect(stranger.getByRole("heading", { name: "Not found" })).toBeVisible();
  await context.close();
  expect((await (await page.request.get("/api/export")).json()).workouts).toHaveLength(1);

  await page.goto("/settings");
  await page.getByRole("button", { name: "Sign out" }).tap();
  await expect(page).toHaveURL(/\/$/);
  const left = await page.evaluate(() => new Promise((resolve) => { const open = indexedDB.open("fitness"); open.onsuccess = () => { const all = open.result.transaction(["sessions", "bundles"]); const counts: number[] = []; for (const name of ["sessions", "bundles"]) { const request = all.objectStore(name).count(); request.onsuccess = () => counts.push(request.result); } all.oncomplete = () => resolve(counts); }; }));
  expect(left).toEqual([0, 0]);
});
