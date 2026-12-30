import AxeBuilder from "@axe-core/playwright";
import { expect, signUp, test } from "./helpers";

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

for (const scheme of ["light", "dark"] as const) {
  test(`every screen fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(60_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const visit = async (paths: string[]) => {
      for (const path of paths) {
        await page.goto(path);
        await page.evaluate(() => document.fonts.ready);
        for (const size of sizes) {
          await page.setViewportSize(size);
          const label = `${path} at ${size.width}`;
          const problems = await page.evaluate(() => {
            const found: string[] = [];
            if (document.documentElement.scrollWidth > innerWidth) found.push(`sideways scroll of ${document.documentElement.scrollWidth}`);
            for (const el of document.querySelectorAll<HTMLElement>("a, button, input:not([type=radio]), select")) {
              const box = el.getBoundingClientRect();
              if (box.width && (box.height < 44 || box.width < 44)) found.push(`small target: ${el.textContent || el.getAttribute("aria-label")} ${box.width}x${box.height}`);
              // Something invisible on top would swallow the tap. The floating tab bar is allowed to cover a scrolling page.
              for (const part of [0.1, 0.5, 0.9]) {
                const y = box.y + box.height * part;
                const top = box.width && y > 0 && y < innerHeight ? document.elementFromPoint(box.x + box.width / 2, y) : null;
                if (top && !el.contains(top) && !top.closest("nav")) found.push(`covered: ${el.textContent || el.getAttribute("aria-label")} by ${top.className}`);
              }
              if (el.matches("input, select") && parseFloat(getComputedStyle(el).fontSize) < 16) found.push("input text under 16px");
            }
            return found;
          });
          expect(problems, label).toEqual([]);
          if (size.width !== 844) await page.screenshot({ path: `.screens/app/${(path.slice(1) || "landing")}-${scheme}-${size.width}-${browserName}.png` });
        }
        await page.setViewportSize({ width: 390, height: 844 });
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
        expect(violations.map((v) => `${path}: ${v.id} ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
      }
    };
    await visit(open);
    await signUp(page);
    await visit(mine);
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
