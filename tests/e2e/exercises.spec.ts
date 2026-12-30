import { randomInt } from "node:crypto";
import sharp from "sharp";
import { expect, onboard, signUp, test } from "./helpers";

test("the library opens from Today and Plan before there is a plan", async ({ page }) => {
  await signUp(page);
  for (const path of ["/today", "/plan"]) {
    await page.goto(path);
    await page.getByRole("link", { name: /All exercises/ }).tap();
    await expect(page.getByRole("heading", { level: 1, name: "Exercises" })).toBeVisible();
  }
  await page.locator('a[href="/exercises/backpack-squat"]').tap();
  await expect(page.getByRole("heading", { level: 1, name: "Backpack squat" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Add to my plan" })).toHaveCount(0);
});

test("find an exercise, add a new one, put it in the plan, and archive it", async ({ page, browser }) => {
  test.setTimeout(90_000);
  await signUp(page);
  await onboard(page);
  await page.goto("/plan");
  await page.getByRole("link", { name: "All exercises" }).tap();

  // Search knows other names, filters stay when coming back.
  const search = page.getByRole("searchbox", { name: "Search exercises" });
  await search.fill("db lateral raises");
  await expect(page.getByRole("link", { name: /^Dumbbell lateral raise/ })).toBeVisible();
  await search.fill("");
  await page.getByRole("button", { name: "Filter and sort" }).tap();
  await page.getByRole("radio", { name: "Chest" }).check();
  await page.getByRole("radio", { name: "Hardest first" }).check();
  await page.getByRole("button", { name: /^Show \d+ exercises/ }).tap();
  await expect(page.getByText(/: chest, hardest first/)).toBeVisible();
  await expect(page).toHaveURL(/muscle=chest/);
  await page.locator("main li a").first().tap();
  await expect(page.getByRole("heading", { name: "How to do it" })).toBeVisible();
  await page.goBack();
  await expect(page.getByText(/: chest, hardest first/)).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).tap();

  // Not in the library, so add it. A name that exists is caught first.
  await search.fill("wall lateral hold");
  await page.getByRole("link", { name: "Add “wall lateral hold”" }).tap();
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await expect(name).toHaveValue("Wall lateral hold");
  await name.fill("pushups");
  await expect(page.getByText("This one is already in the library:")).toBeVisible();
  await page.getByRole("button", { name: "Save exercise" }).tap();
  await expect(page.getByText("Choose 1 to 4 main muscles.")).toBeVisible();
  await name.fill("Wall lateral hold");
  await page.locator("[name=primary][value=side_delts]").check();
  await expect(page.getByRole("img", { name: /Muscle map. Works side shoulders/ })).toBeVisible();
  await page.getByLabel(/Closest movement/).selectOption({ label: "Side raise" });
  await page.getByLabel("Seconds").check();
  await page.locator("[name=low]").fill("20");
  await page.locator("[name=high]").fill("30");
  await page.getByLabel("How to do it").fill("Stand beside a wall and push the back of your hand into it.");
  await page.getByLabel(/Common mistakes/).fill("Shrugging");
  await page.locator("[name=skill]").fill("0");
  await page.getByRole("button", { name: "Save exercise" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Wall lateral hold" })).toBeVisible();
  await expect(page.getByText("Added by you")).toBeVisible();
  const address = new URL(page.url()).pathname;

  // Its own picture, seen by nobody else.
  await page.getByLabel("Photo or video").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: await sharp({ create: { width: 90, height: 90, channels: 3, background: "#777" } }).png().toBuffer() });
  await expect(page.getByText("Your picture is saved.")).toBeVisible();
  const src = await page.getByRole("img", { name: "Wall lateral hold" }).getAttribute("src");
  expect((await page.request.get(src!)).headers()["content-type"]).toBe("image/webp");
  await page.getByLabel("Photo or video").setInputFiles({ name: "a.png", mimeType: "image/png", buffer: Buffer.from("<svg onload=alert(1)>") });
  await expect(page.getByText(/That file can’t be read|That file can't be read/)).toBeVisible();
  const other = await browser.newContext({ baseURL: new URL(page.url()).origin, extraHTTPHeaders: { "x-forwarded-for": `10.${randomInt(256)}.${randomInt(256)}.9` } });
  const stranger = await other.newPage();
  await signUp(stranger);
  expect((await stranger.request.get(src!)).status()).toBe(404);
  await stranger.goto(address);
  await expect(stranger.getByRole("heading", { name: "Wall lateral hold" })).toHaveCount(0);
  await other.close();

  // Into the plan, with the effect shown first.
  await page.getByRole("link", { name: "Add to my plan" }).tap();
  await page.getByRole("link", { name: "Nothing, add it as an extra" }).tap();
  await expect(page.getByText(/^\d+ to \d+ min$/)).toBeVisible();
  await expect(page.getByText("Shoulders sets that week")).toBeVisible();
  await page.getByRole("button", { name: /^Every .* workout \(\d+\)$/ }).tap();
  await expect(page).toHaveURL(/\/plan\/[^/]+$/);
  await expect(page.getByText("Wall lateral hold")).toBeVisible();

  // Archiving takes it out of the plan again.
  await page.goto(address);
  await page.getByRole("button", { name: "Archive", exact: true }).tap();
  await page.getByRole("button", { name: "Archive it" }).tap();
  await expect(page.getByText(/^Archived\. Wall lateral hold (becomes|is left out)/)).toBeVisible();
  const { plan, exercises } = await (await page.request.get("/api/export")).json();
  const newest = plan.versions.toSorted((a: { number: number }, b: { number: number }) => b.number - a.number)[0];
  expect(JSON.stringify(newest.workouts)).not.toContain(address.split("/").pop());
  expect(exercises).toHaveLength(1);
  await page.getByRole("button", { name: "Bring it back" }).tap();
  await expect(page.getByText("Back in your library.")).toBeVisible();
});
