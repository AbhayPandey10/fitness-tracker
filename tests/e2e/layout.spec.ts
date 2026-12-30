import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, onboard, signUp, test } from "./helpers";

const open = ["/", "/sign-in", "/sign-up", "/offline"];
const mine = ["/today", "/plan", "/settings"];
const sizes = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 844, height: 390 },
  { width: 1280, height: 800 },
  { width: 1366, height: 650 },
];

/** Checks the open page at every size, takes screenshots, then runs the accessibility rules. */
async function inspect(page: Page, name: string, where: string) {
  // The loading screen would pass every check, so wait for the real page.
  await expect(page.getByRole("status", { name: "Loading" })).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const size of sizes) {
    await page.setViewportSize(size);
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) found.push(`sideways scroll of ${document.documentElement.scrollWidth}`);
      for (const el of document.querySelectorAll<HTMLElement>("a, button, summary, select, textarea, input:not([type=radio], [type=checkbox], [type=hidden]), label:has([type=radio], [type=checkbox])")) {
        const box = el.getBoundingClientRect();
        if (!box.width) continue;
        const label = `${el.textContent || el.getAttribute("aria-label")}`.trim().slice(0, 60);
        if (Math.round(box.height) < 44 || Math.round(box.width) < 44) found.push(`small target: ${label} ${box.width}x${box.height}`);
        // Something invisible on top would swallow the tap. Floating bars are allowed to cover a scrolling page.
        for (const part of [0.1, 0.5, 0.9]) {
          const y = box.y + box.height * part;
          const top = y > 0 && y < innerHeight ? document.elementFromPoint(box.x + box.width / 2, y) : null;
          if (top && !el.contains(top) && !top.closest("nav, [data-floating]")) found.push(`covered: ${label} by ${top.className}`);
        }
        if (el.matches("input, select, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16) found.push("input text under 16px");
      }
      // Words wider than their own box are cut off or spill over a neighbour.
      for (const el of document.querySelectorAll<HTMLElement>("h1, h2, p, span, dt, dd, legend, label")) {
        const clipped = el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0 && getComputedStyle(el).display !== "inline" && !el.closest(".sr-only, .truncate") && !el.classList.contains("sr-only");
        if (clipped && el.childElementCount === 0) found.push(`text too wide: ${el.textContent?.slice(0, 40)}`);
      }
      return [...new Set(found)];
    });
    expect(problems, `${name} at ${size.width}`).toEqual([]);
    if (size.width <= 430 || size.height === 800) await page.screenshot({ path: `.screens/app/${name}-${where}-${size.width}.png`.replace(/-(\w+)-(\w+)-(\d+)\.png$/, "-$1-$3-$2.png"), fullPage: size.width === 390 });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
}

for (const scheme of ["light", "dark"] as const) {
  const calm = (page: Page) => page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
  test(`every screen fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(60_000);
    await calm(page);
    const visit = async (paths: string[]) => {
      for (const path of paths) {
        await page.goto(path);
        await inspect(page, path.slice(1) || "landing", `${scheme}-${browserName}`);
      }
    };
    await visit(open);
    await signUp(page);
    await visit(mine);
  });

  test(`onboarding and the plan fit and are accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    await calm(page);
    await signUp(page);
    const where = `${scheme}-${browserName}`;
    await onboard(page, (step) => inspect(page, `setup_${step}`, where));
    await inspect(page, "ready", where);
    for (const path of ["/today", "/plan", "/plan?week=9"]) {
      await page.goto(path);
      await inspect(page, `planned_${path.replace(/\W/g, "")}`, where);
    }
    await page.goto("/today");
    await page.getByRole("link", { name: "See workout" }).tap();
    await expect(page.getByRole("link", { name: "Back to the plan" })).toBeVisible();
    await page.locator("summary").first().tap();
    await inspect(page, "workout", where);
  });
}

test("a long page can be scrolled clear of the tab bar", async ({ page }) => {
  await signUp(page);
  await page.goto("/settings");
  const last = page.getByRole("button", { name: "Delete account" });
  await expect(last).toBeVisible();
  const bar = (await page.getByRole("navigation", { name: "Main" }).boundingBox())!;
  await expect
    .poll(async () => {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const box = (await last.boundingBox())!;
      return box.y + box.height;
    })
    .toBeLessThanOrEqual(bar.y);
});
