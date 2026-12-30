// Exercises the prototype controls with touch in Chromium and WebKit at 390 px.
import { chromium, webkit } from "playwright";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const run = async (engine) => {
  const browser = await engine.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  await Promise.all(["atlas", "interval", "tape", "studio", "porcelain", "chronograph"].map(async (direction) => {
    const page = await context.newPage();
    const expect = (label, ok) => { if (!ok) { console.log("FAIL", engine.name(), direction, label); process.exitCode = 1; } };
    page.on("pageerror", (error) => expect(error.message, false));
    await page.goto(pathToFileURL(resolve(`design/directions/${direction}.html`)).href);
    const water = page.locator("[data-water]");
    if (await water.count()) { await water.tap(); expect("water", (await page.locator("[data-litres]").innerText()) === "1.5"); }
    await page.locator('a[href="#player"]').first().tap();
    await page.locator('[data-step="kg:1"]').tap();
    await page.locator('[data-step="reps:-1"]').tap();
    await page.waitForTimeout(400);
    expect("weight", (await page.locator("[data-v=kg]").textContent()) === (["atlas", "interval", "tape"].includes(direction) ? "12.5" : "24"));
    expect("reps", (await page.locator("[data-v=reps]").textContent()) === "10");
    if (direction === "tape") {
      await page.locator("[data-scale=reps]").evaluate((el) => { el.scrollLeft = 8 * 14; });
      await page.waitForTimeout(500);
      expect("tape slide", (await page.locator("[data-v=reps]").innerText()) === "8");
    }
    await page.locator("[data-finish]").tap();
    expect("finish", (await page.locator("[data-finish]").innerText()) === "Finish set 3");
    expect("rest restarts", /^1:(30|29|28)$/.test(await page.locator("[data-rest]").innerText()));
    await page.locator('#player a[href="#today"]').tap();
    expect("back to today", await page.locator("#today").waitFor({ state: "visible", timeout: 3000 }).then(() => true, () => false));
  }));
  await browser.close();
  console.log(engine.name(), "controls checked");
};
await Promise.all([run(chromium), run(webkit)]);
