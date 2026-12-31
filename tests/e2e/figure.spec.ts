import { expect, onboard, signUp, test } from "./helpers";

// Test browsers draw without a graphics chip unless asked, and the app then shows the simple picture instead.
test.use({ serviceWorkers: "block", launchOptions: async ({ browserName }, provide) => { await provide(browserName === "chromium" ? { args: ["--ignore-gpu-blocklist", ...(process.platform === "win32" ? ["--use-angle=d3d11"] : [])] } : {}); } });

test("a live figure loads, pauses and turns", async ({ page }) => {
  await signUp(page);
  await page.goto("/exercises/backpack-squat");
  const figure = page.locator("[data-figure]");
  await expect(figure).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  await expect(figure).toHaveAccessibleName(/^Pause movement\. Backpack squat\. Working muscles in red: quads, glutes/);
  // It must follow the finger during the drag, while the movement is playing, not only afterwards.
  const turn = async () => Number(await figure.locator("canvas").getAttribute("data-turn"));
  const area = (await figure.boundingBox())!;
  const start = await turn();
  await page.mouse.move(area.x + 100, area.y + 100);
  await page.mouse.down();
  await page.mouse.move(area.x + 150, area.y + 100, { steps: 5 });
  // It may run a few degrees ahead of a moving finger, and rests exactly under it.
  expect(Math.abs((await turn()) - start - 50)).toBeLessThanOrEqual(5.1);
  await expect.poll(turn).toBeCloseTo(start + 50, 0);
  await page.mouse.move(area.x + 100, area.y + 100, { steps: 5 });
  await expect.poll(turn).toBeCloseTo(start, 0);
  await page.waitForTimeout(150);
  await page.mouse.up();
  await figure.click();
  await expect(figure).toHaveAccessibleName(/^Play movement/);
  const before = await figure.screenshot();
  const box = (await figure.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2, { steps: 6 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  // Turning is not a tap, so it stays paused.
  await expect(figure).toHaveAccessibleName(/^Play movement/);
  expect((await figure.screenshot()).equals(before)).toBe(false);
});

test("reduced motion starts still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signUp(page);
  await page.goto("/exercises/backpack-squat");
  await expect(page.locator("[data-figure]")).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  const figure = page.locator("[data-figure]");
  await expect(figure).toHaveAccessibleName(/^Play movement/);
  // It turns with the finger, but doesn't glide on afterwards.
  const area = (await figure.boundingBox())!;
  await page.mouse.move(area.x + 60, area.y + 100);
  await page.mouse.down();
  await page.mouse.move(area.x + 200, area.y + 100, { steps: 6 });
  await page.mouse.up();
  const released = await figure.locator("canvas").getAttribute("data-turn");
  await page.waitForTimeout(300);
  expect(await figure.locator("canvas").getAttribute("data-turn")).toBe(released);
  // The first key press after a drag counts.
  await figure.press("Enter");
  await expect(figure).toHaveAccessibleName(/^Pause movement/);
});

test("without 3D the drawn frames stand in", async ({ page }) => {
  await page.route("**/figures/model/body.bin*", (route) => route.abort());
  await signUp(page);
  await page.goto("/exercises/backpack-squat");
  await expect(page.locator(".strip")).toBeVisible();
});

test("touching a gliding figure stops it without pausing the movement", async ({ page }) => {
  await signUp(page);
  await page.goto("/exercises/bodyweight-squat");
  const figure = page.locator("[data-figure]");
  await expect(figure).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  const turn = async () => Number(await figure.locator("canvas").getAttribute("data-turn"));
  const area = (await figure.boundingBox())!;
  await page.mouse.move(area.x + 60, area.y + 100);
  await page.mouse.down();
  await page.mouse.move(area.x + 260, area.y + 100, { steps: 8 });
  await page.mouse.up();
  const released = await turn();
  await expect.poll(turn).toBeGreaterThan(released + 5);
  await page.mouse.down();
  const caught = await turn();
  await page.waitForTimeout(200);
  expect(await turn()).toBe(caught);
  await page.mouse.up();
  await expect(figure).toHaveAccessibleName(/^Pause movement/);
});

test("a figure comes back when the phone takes its drawing surface away", async ({ page }) => {
  await signUp(page);
  await page.goto("/exercises/bodyweight-squat");
  const figure = page.locator("[data-figure]");
  await expect(figure).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  await figure.locator("canvas").evaluate((canvas: HTMLCanvasElement) => { canvas.dataset.old = "1"; canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext(); });
  await expect(figure.locator("canvas:not([data-old])")).toBeVisible({ timeout: 20_000 });
  await expect(figure).toHaveAttribute("data-figure", "live");
  await expect(page.locator("canvas")).toHaveCount(1);
});

test("a figure comes back when its drawing surface goes while the model loads", async ({ page }) => {
  await signUp(page);
  await page.addInitScript(() => {
    const surfaces: HTMLCanvasElement[] = [];
    Object.assign(window, { surfaces });
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...all: unknown[]) { if (all[0] === "webgl2" && !surfaces.includes(this)) surfaces.push(this); return Reflect.apply(original, this, all); } as typeof original;
  });
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/figures/model/body.bin*", async (route) => { await gate; await route.continue(); });
  await page.goto("/exercises/bodyweight-squat");
  // The first is the check for a graphics chip, the second is the stage.
  const count = () => page.evaluate(() => (window as unknown as { surfaces: HTMLCanvasElement[] }).surfaces.length);
  await expect.poll(count, { timeout: 20_000 }).toBeGreaterThan(1);
  await page.waitForTimeout(500);
  await page.evaluate(() => (window as unknown as { surfaces: HTMLCanvasElement[] }).surfaces.at(-1)!.getContext("webgl2")!.getExtension("WEBGL_lose_context")!.loseContext());
  release();
  const figure = page.locator("[data-figure]");
  await expect(figure).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  expect(await figure.locator("canvas").evaluate((canvas: HTMLCanvasElement) => canvas.getContext("webgl2")!.isContextLost())).toBe(false);
});

test("quick changes between exercises leave one working figure", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await signUp(page);
  await page.goto("/exercises/backpack-squat");
  await page.locator('a[href="/exercises/bodyweight-squat"]').click();
  await expect(page.getByRole("heading", { level: 1, name: "Bodyweight squat" })).toBeVisible();
  // Leaves again before the figure could finish loading.
  for (const way of [-1, 1, -1, 1, -1, 1]) { await page.evaluate((by) => history.go(by), way); await page.waitForTimeout(120); }
  await expect(page).toHaveURL(/bodyweight-squat/);
  await expect(page.getByRole("heading", { level: 1, name: "Bodyweight squat" })).toBeVisible();
  await expect(page.locator("[data-figure]")).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
  await expect(page.locator("[data-figure]")).toHaveAccessibleName(/Bodyweight squat/);
  await expect(page.locator("canvas")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test.describe("offline", () => {
  test.use({ serviceWorkers: "allow" });
  test("a stored workout shows its live figure without a connection", async ({ page, context, browserName }) => {
    test.skip(browserName === "webkit", "Playwright cannot take WebKit offline with a service worker");
    test.setTimeout(90_000);
    await signUp(page);
    await onboard(page);
    await page.goto("/today");
    const key = (await page.getByRole("link", { name: "See the exercises" }).getAttribute("href"))!.split("/").pop()!;
    await page.goto(`/exercises/bodyweight-squat/add?day=${key}`);
    await page.getByRole("button", { name: "Only this workout" }).tap();
    await expect(page).toHaveURL(new RegExp(`/plan/${key}`));
    await page.goto("/today");
    await page.evaluate(() => navigator.serviceWorker.ready);
    await page.reload();
    const stored = (path: string) => page.evaluate(async (one) => !!(await caches.match(one, { ignoreSearch: true })), path);
    for (const path of ["/workout", "/figures/model/body.bin", "/figures/model/bodyweight-squat.webp"]) await expect.poll(() => stored(path), { timeout: 20_000 }).toBe(true);
    await page.waitForLoadState("networkidle");
    await context.setOffline(true);
    await page.goto(`/workout?key=${key}`);
    await page.getByRole("button", { name: /Exercise 1 of/ }).tap();
    await page.getByRole("button", { name: /Bodyweight squat/ }).first().tap();
    await expect(page.locator("[data-figure]")).toHaveAttribute("data-figure", "live", { timeout: 20_000 });
    await expect(page.locator("[data-figure]")).toHaveAccessibleName(/Bodyweight squat/);
  });
});
