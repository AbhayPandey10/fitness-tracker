import type { Page } from "@playwright/test";
import { expect, onboard, signUp, test } from "./helpers";

/** Notes a number on every frame from now on. `seen` gives the different ones, in order. */
const watch = (page: Page, read: string) =>
  page.evaluate(`(() => { const seen = window.seen = []; const run = window.run = {}; (function look() { if (window.run !== run) return; const now = ${read}; if (seen.at(-1) !== now) seen.push(now); requestAnimationFrame(look); })(); })()`);
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: number[] }).seen);

const SHEET = 'Math.round(document.querySelector("dialog.sheet").getBoundingClientRect().top)';
const DETAILS = 'Math.round(document.querySelector("details").getBoundingClientRect().height)';
const filter = (page: Page) => page.getByRole("button", { name: "Filter and sort" });
/** The hidden sheet of the library, and its resting place. */
const sheetTop = (page: Page) => page.evaluate(SHEET) as Promise<number>;

async function openLibrary(page: Page) {
  await signUp(page);
  await page.goto("/exercises");
  // Waits for the scripts: before them nothing opens. A key, because iPhones don't focus a button that was tapped.
  await expect(async () => { await filter(page).press("Enter"); await expect(page.locator("dialog[open]")).toBeVisible({ timeout: 500 }); }).toPass();
  await expect.poll(() => page.evaluate(() => document.querySelector("dialog.sheet")!.getAnimations().length)).toBe(0);
}

test("a sheet slides away, gives the page back at once and returns the focus", async ({ page }) => {
  await openLibrary(page);
  const rest = await sheetTop(page);
  await watch(page, SHEET);
  await page.getByRole("button", { name: "Close" }).tap();
  // Closed for everyone who can't see it, while it is still on its way out with its content.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(filter(page)).toBeFocused();
  await expect(page.locator("dialog.sheet").first()).toBeHidden();
  const tops = await seen(page);
  expect(tops.some((top) => top > rest + 20 && top < 820), `${tops}`).toBe(true);
  // Opening again in the middle of closing leaves it open and fresh.
  await filter(page).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await filter(page).tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect.poll(() => sheetTop(page)).toBe(rest);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("dragging the top of a sheet down closes it, a small drag does not", async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "Playwright cannot send moving touches to WebKit");
  await openLibrary(page);
  const rest = await sheetTop(page);
  const touch = await page.context().newCDPSession(page);
  const drag = async (to: number, steps = 8) => {
    const point = (y: number) => [{ x: 150, y: rest + 30 + y }];
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: point(0) });
    for (let step = 1; step <= steps; step++) { await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: point((to * step) / steps) }); await page.waitForTimeout(20); }
    await page.waitForTimeout(120);
    const at = await sheetTop(page);
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    return at;
  };
  expect(await drag(70)).toBeGreaterThan(rest + 40);
  await expect.poll(() => sheetTop(page)).toBe(rest);
  await expect(page.getByRole("dialog")).toBeVisible();
  await drag(480);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(filter(page)).toBeFocused();
});

test("content opens by height, and hidden content can't be reached", async ({ page }) => {
  await signUp(page);
  await onboard(page);
  await page.goto("/plan?week=2");
  await page.locator("main section.card a[href^='/plan/']").first().tap();
  const first = page.locator("details").first();
  await expect(first).toBeVisible();
  await page.waitForLoadState("networkidle");
  const closed = await page.evaluate(DETAILS) as number;
  await watch(page, DETAILS);
  await first.locator("summary").tap();
  await expect(first.getByRole("link", { name: "More about this exercise" })).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.querySelector("details")!.querySelector(":scope > div")!.getAnimations().length)).toBe(0);
  const open = await page.evaluate(DETAILS) as number;
  const heights = await seen(page);
  expect(heights.some((height) => height > closed + 5 && height < open - 5), `${heights}`).toBe(true);
  // It never grows past its final size, so nothing jumps at the end.
  expect(Math.max(...heights)).toBeLessThanOrEqual(open);
  await first.locator("summary").tap();
  await expect.poll(() => page.evaluate(DETAILS)).toBe(closed);

  // A follow-up question, opened by CSS alone.
  await page.goto("/onboarding/place");
  const gym = page.getByRole("group", { name: "What does your gym have?" });
  await expect(gym).toBeHidden();
  await page.getByLabel("Both", { exact: true }).check();
  await expect(gym).toBeVisible();
  await page.getByLabel("At home", { exact: true }).check();
  await expect(gym).toBeHidden();
});

test("pages change without waiting, and nothing of the old page stays", async ({ page }) => {
  await signUp(page);
  await page.waitForLoadState("networkidle");
  // The copies need the styles, which are read a moment after the page is ready.
  await page.waitForTimeout(800);
  await watch(page, 'document.querySelectorAll(".page-copy").length');
  const nav = page.getByRole("navigation", { name: "Main" });
  for (const tab of ["Plan", "Progress", "Coach", "Today", "Plan"]) await nav.getByRole("link", { name: tab }).tap();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole("heading", { level: 1, name: "Plan" })).toBeVisible();
  expect(Math.max(...await seen(page))).toBeGreaterThan(0);
  await expect(page.locator(".page-copy")).toHaveCount(0);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Plan" })).toHaveCount(0);
  await expect(page.locator(".page-copy")).toHaveCount(0);
});

test.describe("with less motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });
  test("everything changes at once", async ({ page }) => {
    await openLibrary(page);
    const rest = await sheetTop(page);
    await watch(page, SHEET);
    await page.getByRole("button", { name: "Close" }).tap();
    await expect(page.locator("dialog.sheet").first()).toBeHidden();
    const between = (await seen(page)).filter((top) => top > rest && top < 840);
    expect(between).toEqual([]);
    await watch(page, 'document.querySelectorAll(".page-copy").length');
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Plan" }).tap();
    await expect(page.getByRole("heading", { level: 1, name: "Plan" })).toBeVisible();
    expect(Math.max(...await seen(page))).toBe(0);
  });
});
