import { expect, signUp, test } from "./helpers";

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
  expect(await turn()).toBeCloseTo(start + 50, 0);
  await page.mouse.move(area.x + 100, area.y + 100, { steps: 5 });
  expect(await turn()).toBeCloseTo(start, 0);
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
  await expect(page.locator("[data-figure]")).toHaveAccessibleName(/^Play movement/);
});

test("without 3D the drawn frames stand in", async ({ page }) => {
  await page.route("**/figures/model/body.bin*", (route) => route.abort());
  await signUp(page);
  await page.goto("/exercises/backpack-squat");
  await expect(page.locator(".strip")).toBeVisible();
});
