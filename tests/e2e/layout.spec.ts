import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, firstWorkout, onboard, signUp, test, trainedBefore } from "./helpers";

const open = ["/", "/sign-in", "/sign-up", "/offline"];
const mine = ["/today", "/plan", "/settings", "/progress", "/progress/body", "/progress/photos", "/progress/records", "/progress/ranks"];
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
  await expect(page.getByText("Opening your workout")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const size of sizes) {
    await page.setViewportSize(size);
    // The page reacts to the new size a moment later.
    await page.waitForFunction(([width, height]) => innerWidth === width && Math.abs((visualViewport?.height ?? innerHeight) - height!) < 2, [size.width, size.height]);
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    const problems = await page.evaluate(() => {
      const found: string[] = [];
      if (document.documentElement.scrollWidth > innerWidth) found.push(`sideways scroll of ${document.documentElement.scrollWidth}`);
      // An open sheet makes the page behind it unreachable, so only the sheet counts.
      const sheet = document.querySelector("dialog[open]");
      const area = sheet?.getBoundingClientRect() ?? new DOMRect(0, 0, innerWidth, innerHeight);
      for (const el of (sheet ?? document).querySelectorAll<HTMLElement>("a, button, summary, select, textarea, input:not([type=radio], [type=checkbox], [type=hidden]), label:has([type=radio], [type=checkbox])")) {
        const box = el.getBoundingClientRect();
        // Things inside a closed section still have a size, but nobody can see or tap them.
        if (!box.width || !el.checkVisibility({ visibilityProperty: true })) continue;
        const label = `${el.textContent || el.getAttribute("aria-label")}`.trim().slice(0, 60);
        if (Math.round(box.height) < 44 || Math.round(box.width) < 44) found.push(`small target: ${label} ${box.width}x${box.height}`);
        // Something invisible on top would swallow the tap. Floating bars are allowed to cover a scrolling page.
        for (const part of [0.1, 0.5, 0.9]) {
          const y = box.y + box.height * part;
          const x = box.x + box.width / 2;
          // A chip that is still to be scrolled to lies outside the sheet.
          const inside = x > area.left && x < area.right && y > Math.max(0, area.top) && y < Math.min(innerHeight, area.bottom);
          const top = inside ? document.elementFromPoint(x, y) : null;
          if (top && !el.contains(top) && !top.closest("nav, [data-floating]")) found.push(`covered: ${label} by ${top.className}`);
        }
        if (el.matches("input, select, textarea") && parseFloat(getComputedStyle(el).fontSize) < 16) found.push("input text under 16px");
      }
      for (const el of document.querySelectorAll<HTMLInputElement>("input:not([type=radio], [type=checkbox], [type=hidden])")) if (el.clientWidth && el.scrollWidth > el.clientWidth + 1) found.push(`number or text cut off: ${el.value}`);
      // Words wider than their own box are cut off or spill over a neighbour. A box of 1 px is text only for screen readers.
      for (const el of document.querySelectorAll<HTMLElement>("h1, h2, p, span, dt, dd, legend, label")) {
        const clipped = el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 1 && getComputedStyle(el).display !== "inline" && !el.closest(".sr-only, .truncate") && !el.classList.contains("sr-only");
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
    test.setTimeout(150_000);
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

  test(`the exercise library fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    const where = `${scheme}-${browserName}`;
    await calm(page);
    await signUp(page);
    await page.goto("/exercises");
    await inspect(page, "exercises", where);
    await page.goto("/exercises/pull-up");
    await inspect(page, "exercise", where);
    await page.goto("/exercises/new?name=Wall%20hold");
    await page.locator("[name=primary][value=side_delts]").check();
    await inspect(page, "exercise_form", where);
    await onboard(page);
    await page.goto("/exercises/band-lateral-raise/add");
    await inspect(page, "exercise_add", where);
  });

  test(`onboarding fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    await calm(page);
    await signUp(page);
    await onboard(page, (step) => inspect(page, `setup_${step}`, `${scheme}-${browserName}`));
  });

  test(`the plan fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(90_000);
    await calm(page);
    await signUp(page);
    const where = `${scheme}-${browserName}`;
    await onboard(page);
    await inspect(page, "ready", where);
    for (const path of ["/today", "/plan", "/plan?week=9"]) {
      await page.goto(path);
      await inspect(page, `planned_${path.replace(/\W/g, "")}`, where);
    }
    await page.goto("/onboarding/limits");
    await page.getByLabel("Knee").check();
    await page.getByRole("button", { name: "Save" }).tap();
    await expect(page.getByRole("heading", { name: "Your answers" })).toBeVisible();
    await inspect(page, "answers", where);
    await page.getByRole("link", { name: "See what changes" }).tap();
    await inspect(page, "review", where);
    await page.goto("/today");
    await page.getByRole("link", { name: "See the exercises" }).tap();
    await expect(page.getByRole("link", { name: "Back to the plan" })).toBeVisible();
    await page.locator("summary").first().tap();
    await inspect(page, "workout", where);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`the workout player fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await signUp(page);
    await onboard(page);
    const where = `${scheme}-${browserName}`;
    const { path, bundle } = await firstWorkout(page);
    await page.goto(path);
    await inspect(page, "player_start", where);
    // Which exercise comes first depends on the day, and this needs one with a weight.
    const weighted = bundle.exercises.find(({ loadType }) => loadType !== "bodyweight")!;
    await page.getByRole("button", { name: /^Exercise 1 of/ }).tap();
    await page.locator("dialog[open]").getByRole("button", { name: new RegExp(weighted.name) }).tap();
    await page.getByRole("textbox", { name: "weight" }).fill("12.5");
    await page.getByRole("button", { name: /^Finish set/ }).tap();
    await inspect(page, "player_rest", where);
    for (const [button, name] of [["Swap this exercise", "swap"], ["How to do it", "how"], [/^Change logged sets/, "sets"], [/^Rest, /, "timer"], [/^Exercise \d+ of/, "list"]] as const) {
      await page.getByRole("button", { name: button }).tap();
      await page.locator("dialog[open]").waitFor();
      await page.waitForTimeout(150);
      await page.screenshot({ path: `.screens/app/sheet_${name}-${scheme}-390-${browserName}.png` });
      if (name !== "list") await page.getByRole("button", { name: "Close" }).tap();
    }
    await page.getByRole("button", { name: "Finish early" }).tap();
    await inspect(page, "finish", where);
    await page.getByRole("button", { name: "Save workout" }).tap();
    await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();
    await inspect(page, "today_done", where);
    await page.getByRole("link", { name: "See what you did" }).tap();
    await expect(page.getByRole("button", { name: "Delete this workout" })).toBeVisible();
    await inspect(page, "log", where);
    for (const path of ["/progress", "/progress/body", "/progress/records"]) {
      await page.goto(path);
      await inspect(page, `trained_${path.slice(1).replace("/", "_")}`, where);
    }
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`food fits and is accessible in ${scheme}`, async ({ page, browserName }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    const where = `${scheme}-${browserName}`;
    await signUp(page);
    await page.goto("/diet");
    await inspect(page, "diet_before", where);
    await onboard(page);
    await page.goto("/diet");
    await inspect(page, "diet", where);
    await page.getByRole("link", { name: "Recipe" }).tap();
    await page.getByRole("button", { name: "Add to shopping list" }).tap();
    await expect(page.getByRole("link", { name: "See the list" })).toBeVisible();
    await inspect(page, "diet_meal", where);
    for (const path of ["/diet/shopping", "/diet/targets"]) {
      await page.goto(path);
      await inspect(page, path.slice(1).replace("/", "_"), where);
    }
    await page.goto("/diet");
    await page.locator("main .pill").tap();
    await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
    await inspect(page, "diet_logged", where);
    const sheets = [["Show other options", "food"], ["I ate out", "out"], [/^Weight/, "weight"], [/^[A-Z][a-z]+ logged /, "logged"]] as const;
    for (const [button, name] of sheets) {
      // Late in the evening nothing is left to open, and the last card offers only the food sheet.
      const opener = page.getByRole("button", { name: button });
      if (!(await opener.count())) continue;
      await opener.first().tap();
      await page.locator("dialog[open]").waitFor();
      if (name === "food") await page.locator("[data-food]").first().waitFor();
      await inspect(page, `diet_sheet_${name}`, where);
      await page.getByRole("button", { name: "Close", exact: true }).tap();
    }
  });
}

test("the button that logs the next meal is in view, before and after a log", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signUp(page);
  await onboard(page);
  const bar = page.getByRole("navigation", { name: "Main" });
  const inView = async (name: RegExp, where: string) => {
    const button = page.getByRole("button", { name });
    for (const height of [664, 844]) {
      await page.setViewportSize({ width: 390, height });
      await expect(button).toBeVisible();
      // WebKit needs a moment to lay the page out again after a resize.
      await expect(async () => {
        await page.evaluate(() => scrollTo(0, 0));
        const [box, nav] = [(await button.boundingBox())!, (await bar.boundingBox())!];
        expect(box.y, `${where} at ${height}`).toBeGreaterThanOrEqual(0);
        expect(box.y + box.height, `${where} at ${height}`).toBeLessThanOrEqual(nav.y);
      }).toPass({ timeout: 4000 });
    }
  };
  // Yesterday starts at breakfast at any hour. Today is checked as it is now.
  await page.goto("/diet");
  await inView(/^Log (breakfast|lunch|snack|dinner)$/, "today");
  await page.getByRole("link", { name: "Day before" }).tap();
  await expect(page.getByText(/^Yesterday, /)).toBeVisible();
  await inView(/^Log breakfast$/, "start");
  for (const [meal, next] of [["breakfast", "lunch"], ["lunch", "snack"], ["snack", "dinner"]] as const) {
    await page.waitForTimeout(800);
    await page.getByRole("button", { name: `Log ${meal}`, exact: true }).tap();
    await inView(new RegExp(`^Log ${next}$`), `after ${meal}`);
    // Which meal comes next varies, so the longest wording is checked too: a name, a reason and a portion of two lines each.
    if (meal === "breakfast") {
      await page.evaluate(() => {
        const open = document.querySelector("button[aria-expanded=true]")!;
        open.textContent = "Peanut and sesame laddoo with a glass of milk";
        open.closest("li")!.querySelector("p")!.append(", and it fits what is left for lunch");
        document.querySelector("[aria-label=Portion] p > span:last-child")!.textContent = "One is 1 large bowl of khichdi and 1 bowl of curd";
      });
      await inView(/^Log lunch$/, "longest wording");
    }
  }
});

test("food, Today, Progress and ranks can be read with text twice as large", async ({ page }) => {
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signUp(page);
  await onboard(page);
  const { bundle } = await firstWorkout(page);
  for (const days of [9, 6, 3]) await trainedBefore(page, bundle, days);
  // From the very start, as on a phone that is set up this way.
  await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => document.head.appendChild(document.createElement("style")).append("html { font-size: 200% }")));
  const check = async (name: string) => {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      const problems = await page.evaluate((width) => {
        const found: string[] = [];
        if (document.documentElement.scrollWidth > width) found.push(`sideways scroll of ${document.documentElement.scrollWidth}`);
        const area = document.querySelector("dialog[open]") ?? document.querySelector("main")!;
        const words: { text: string; box: DOMRect; el: HTMLElement }[] = [];
        const walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const el = node.parentElement!;
          if (!node.textContent!.trim() || !el.checkVisibility() || el.closest(".sr-only, .drum-ghost, .day-bar") || (area.tagName === "MAIN" && el.closest("dialog"))) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const box of range.getClientRects()) if (box.width > 1) words.push({ text: node.textContent!.trim().slice(0, 30), box, el });
        }
        for (const [index, a] of words.entries()) {
          if (!a.el.closest(".chips") && (a.box.left < -1 || a.box.right > width + 1)) found.push(`off the side: ${a.text}`);
          for (const b of words.slice(index + 1)) {
            if (a.el === b.el) continue;
            const wide = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
            // Lines of text sit close together, so their boxes may touch a little.
            const high = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
            if (wide > 2 && high > Math.min(a.box.height, b.box.height) * 0.4) found.push(`"${a.text}" over "${b.text}"`);
          }
        }
        const shown = (el: Element) => el.checkVisibility() && !el.closest(".sr-only, .chips, .day-bar") && !(area.tagName === "MAIN" && el.closest("dialog"));
        for (const icon of area.querySelectorAll("svg")) {
          const box = icon.getBoundingClientRect();
          const under = shown(icon) && words.find((word) => Math.min(word.box.right, box.right) - Math.max(word.box.left, box.left) > 2 && Math.min(word.box.bottom, box.bottom) - Math.max(word.box.top, box.top) > 6);
          if (under) found.push(`icon over "${under.text}"`);
        }
        for (const el of area.querySelectorAll("button, a, input, .drum")) {
          const around = el.closest(".card, dialog, main")!.getBoundingClientRect();
          if (shown(el) && el.getBoundingClientRect().right > around.right + 1) found.push(`outside its card: ${el.textContent || el.tagName}`);
        }
        for (const { text, box, el } of words) {
          const around = el.closest(".drum, .pill, .pill-quiet, .card, dialog");
          if (around && !el.closest(".chips") && box.right > around.getBoundingClientRect().right + 1) found.push(`spills out: ${text}`);
        }
        for (const input of area.querySelectorAll<HTMLInputElement>("input:not([type=radio], [type=checkbox])")) if (input.clientWidth < 40 || input.scrollWidth > input.clientWidth + 1) found.push(`field too narrow: ${input.value}`);
        return [...new Set(found)];
      }, width);
      expect(problems, `${name} at ${width}`).toEqual([]);
      await page.screenshot({ path: `.screens/app/big_${name}-${width}.png`, fullPage: !(await page.locator("dialog[open]").count()) });
    }
  };
  const dialog = page.getByRole("dialog");
  const close = () => page.getByRole("button", { name: "Close", exact: true }).tap();
  await page.goto("/diet");
  await expect(page.getByRole("heading", { level: 2, name: /kcal left of/ })).toBeVisible();
  await check("diet");
  await page.getByRole("button", { name: "I ate out" }).tap();
  await check("out");
  await close();
  await page.getByRole("button", { name: "Show other options" }).tap();
  await dialog.locator("[data-food]").first().waitFor();
  await check("foods");
  await dialog.getByLabel("Search foods").fill("banana");
  await dialog.getByRole("button", { name: /^Banana/ }).first().waitFor();
  await check("search");
  await dialog.getByRole("button", { name: /^Banana/ }).first().tap();
  await check("amount");
  await dialog.getByRole("button", { name: "All foods" }).tap();
  await dialog.getByRole("button", { name: "Type my own" }).tap();
  await check("own");
  await close();
  await page.getByRole("button", { name: /^Weight/ }).tap();
  await check("weight");
  await close();
  await page.locator("main .pill").first().tap();
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await check("logged");
  await page.goto("/today");
  await expect(page.getByRole("link", { name: /See workout|Start workout/ })).toBeVisible();
  await check("today");
  await page.goto("/progress");
  await expect(page.getByRole("link", { name: "Your rank" })).toBeVisible();
  await check("progress");
  await page.goto("/progress/ranks");
  await page.locator("summary").first().tap();
  await check("ranks");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto((await firstWorkout(page)).path);
  await page.getByRole("button", { name: /^(Finish set|Start)/ }).tap();
  await page.getByRole("button", { name: /^Exercise \d+ of/ }).tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await page.getByRole("button", { name: "Save workout" }).tap();
  await page.getByRole("button", { name: "Done", exact: true }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();
  await check("today_done");
});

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
