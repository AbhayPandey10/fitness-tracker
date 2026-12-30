// Screenshots each direction at phone widths and reports overflow, small targets and script errors.
import { chromium, webkit } from "playwright";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const engine = process.argv[2] === "webkit" ? webkit : chromium;
const name = process.argv[2] === "webkit" ? "webkit" : "chromium";
mkdirSync(".screens", { recursive: true });
const browser = await engine.launch();
await Promise.all(
  [[320, 844], [390, 844], [430, 932], [390, 664]].map(async ([width, height]) => {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    for (const direction of (process.argv[3]?.split(",") ?? ["studio", "porcelain", "chronograph"])) {
      for (const screen of ["today", "player"]) {
        const page = await context.newPage();
        page.on("pageerror", (error) => console.log(direction, "ERROR", error.message));
        await page.goto(`${pathToFileURL(resolve(`design/directions/${direction}.html`))}?still#${screen}`);
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(400);
        await page.screenshot({ path: `.screens/${direction}-${screen}-${width}x${height}-${name}.png`, fullPage: false });
        if (screen === "today") await page.screenshot({ path: `.screens/${direction}-${screen}-${width}x${height}-${name}-full.png`, fullPage: true });
        const issues = await page.evaluate(() => {
          const out = [];
          if (document.documentElement.scrollWidth > innerWidth) out.push(`sideways scroll ${document.documentElement.scrollWidth}`);
          for (const el of document.querySelectorAll("a,button")) {
            const box = el.getBoundingClientRect();
            if (box.width && (box.width < 44 || box.height < 44)) out.push(`small target ${el.textContent.slice(0, 20)} ${box.width | 0}x${box.height | 0}`);
          }
          if (location.hash === "#player" && document.documentElement.scrollHeight > innerHeight + 1) out.push(`player taller than screen: ${document.documentElement.scrollHeight}`);
          return out;
        });
        if (issues.length) console.log(name, `${width}x${height}`, direction, screen, issues.join("; "));
        await page.close();
      }
    }
  }),
);
await browser.close();
console.log(name, "done");
