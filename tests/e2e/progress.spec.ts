import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import type { Bundle, Session } from "@/features/workout/types";
import { dayBefore, expect, firstWorkout, onboard, signUp, test, trainedBefore, usualLoad } from "./helpers";

const main = (page: Page) => page.getByRole("button", { name: /^Finish set/ });
/** Finishing before the end is in the list of exercises. */
async function finishEarly(page: Page) {
  await page.getByRole("button", { name: /^Exercise \d+ of/ }).tap();
  await page.getByRole("button", { name: "Finish early" }).tap();
  await page.getByRole("button", { name: "Save workout" }).tap();
}
/** Jumps to an exercise that uses a weight, and says which one. */
async function openWeighted(page: Page, { path, bundle }: { path: string; bundle: Bundle }) {
  const index = bundle.exercises.findIndex((item) => item.loadType !== "bodyweight" && !item.timed);
  const item = bundle.exercises[index]!;
  await page.goto(path);
  await page.getByRole("button", { name: /^Exercise 1 of/ }).tap();
  await page.locator("dialog[open]").getByRole("button", { name: new RegExp(item.name) }).tap();
  await expect(page.getByRole("heading", { level: 1, name: item.name })).toBeVisible();
  return { ...item, load: usualLoad(item), odd: usualLoad(item) * 10 };
}

/** A picture made on the spot, so no photo of anyone is ever in the repository. */
const picture = async (page: Page, colour: string) => Buffer.from(await page.evaluate((fill) => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 600, height: 800 });
  const brush = canvas.getContext("2d")!;
  brush.fillStyle = fill;
  brush.fillRect(0, 0, 600, 800);
  return canvas.toDataURL("image/png").split(",")[1]!;
}, colour), "base64");

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await signUp(page);
  await onboard(page);
});

test("the next workout starts from better numbers, and beating the old ones is a record until the log is corrected", async ({ page }) => {
  const workout = await firstWorkout(page);
  await trainedBefore(page, workout.bundle, 7);
  const item = await openWeighted(page, workout);
  const goal = item.low + 1;
  await expect(page.getByRole("textbox", { name: "weight" })).toHaveValue(`${item.load}`);
  await expect(page.getByRole("textbox", { name: "reps" })).toHaveValue(`${goal}`);
  await expect(page.getByText(/^You did \d+ on every set/)).toBeVisible();

  await main(page).tap();
  await expect(page.getByText(`${item.load} kg × ${goal}`)).toBeVisible();
  await finishEarly(page);
  await expect(page.getByRole("heading", { name: /new record/ })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: item.name }).first()).toBeVisible();
  await page.getByRole("button", { name: "Done" }).tap();
  await expect(page.getByRole("heading", { name: /, done$/ })).toBeVisible();

  const history = `/exercises/${item.exerciseId}/history`;
  await page.goto(`/exercises/${item.exerciseId}`);
  await page.getByRole("link", { name: /Your history/ }).tap();
  await expect(page).toHaveURL(new RegExp(`${history}$`));
  await expect(page.getByRole("link", { name: new RegExp(`${item.load} kg × ${goal}`) })).toBeVisible();

  // A record opens the history inside Progress, and Back returns to the records.
  await page.goto("/progress/records");
  await page.getByRole("link", { name: new RegExp(item.name) }).first().tap();
  await expect(page).toHaveURL(/\/history\?from=records$/);
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Progress" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Back to records" }).tap();
  await expect(page).toHaveURL(/\/progress\/records$/);
  await page.goto(history);

  // Correct the log below the earlier workout: the record goes back to what it was.
  await page.getByRole("link", { name: new RegExp(`${item.load} kg × ${goal}`) }).tap();
  await expect(page.getByRole("heading", { name: "Records from this workout" })).toBeVisible();
  await page.getByRole("button", { name: `Edit ${item.name}` }).tap();
  await page.getByLabel("Set 1 reps").fill("2");
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page.getByRole("heading", { name: "Records from this workout" })).toHaveCount(0);
  await page.goto(history);
  await expect(page.getByText(`${item.load} kg × ${goal}`)).toHaveCount(0);
});

test("a likely typo is asked about before the set is logged", async ({ page }) => {
  const workout = await firstWorkout(page);
  await trainedBefore(page, workout.bundle, 7);
  const { load, odd } = await openWeighted(page, workout);
  await page.getByRole("textbox", { name: "weight" }).fill(`${odd}`);
  await main(page).tap();
  const sheet = page.locator("dialog[open]");
  await expect(sheet.getByText(`${odd} kg? That looks like a typo.`)).toBeVisible();
  // Nothing is logged while the question is open.
  await sheet.getByRole("button", { name: `I meant ${load} kg` }).tap();
  await expect(page.getByText(new RegExp(`\\b${load} kg × `)).first()).toBeVisible();

  // The person has the last word, and isn't asked about the same number again.
  await page.getByRole("textbox", { name: "weight" }).fill(`${odd}`);
  await main(page).tap();
  await sheet.getByRole("button", { name: `${odd} kg is right` }).tap();
  await expect(page.getByText(new RegExp(`${odd} kg × `)).first()).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByRole("heading", { level: 1, name: "Progress" })).toBeVisible();
  await expect(page.getByText(/looks like a typo/)).toHaveCount(0);
});

test("odd numbers that were logged anyway are asked about on Progress", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  await trainedBefore(page, bundle, 9);
  await trainedBefore(page, bundle, 2, { loadKg: () => 800 });
  await page.goto("/progress");
  const question = page.getByRole("heading", { name: /800 kg × \d+\? That looks like a typo\./ });
  await expect(question).toBeVisible();
  await expect(page.getByRole("region", { name: "Records" }).getByText(/800/)).toHaveCount(0);
  const before = await page.getByText(/\d+ to check/).innerText();
  await page.getByRole("button", { name: "Change it" }).tap();
  await page.getByLabel("Weight").fill("12");
  await page.getByRole("button", { name: "Save", exact: true }).tap();
  await expect(page.getByText(before)).toHaveCount(0);
});

test("a number corrected on the log page stays corrected when notes are saved after it", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  const weighted = bundle.exercises.findIndex((item) => item.loadType !== "bodyweight" && !item.timed);
  await trainedBefore(page, bundle, 9);
  const { id } = await trainedBefore(page, bundle, 2, { loadKg: (index) => (index === weighted ? 800 : undefined) });
  await page.goto(`/log/${id}`);
  const question = page.getByRole("heading", { name: /800 kg × \d+\? That looks like a typo\./ });
  // Every set of that exercise has the same odd number, and each one is asked about.
  for (let left = bundle.exercises[weighted]!.sets; left > 0; left--) {
    await expect(question).toBeVisible();
    await page.getByRole("button", { name: "Change it" }).tap();
    await page.getByLabel("Weight").fill("12");
    await page.getByRole("button", { name: "Save", exact: true }).tap();
    await expect(page.getByLabel("Weight")).toHaveCount(0);
  }
  await expect(question).toHaveCount(0);
  await page.getByLabel("Notes").fill("Checked");
  await page.getByRole("button", { name: "Save notes" }).tap();
  await expect(page.getByText("Notes saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Notes")).toHaveValue("Checked");
  await expect(page.getByText(/12 kg/).first()).toBeVisible();
  await expect(page.getByText(/800/)).toHaveCount(0);
});

test.describe("with a lost connection", () => {
  // WebKit sends saves through the service worker, where a test cannot block them.
  test.use({ serviceWorkers: "block" });
  test("sets waiting on the phone and a correction made elsewhere both survive", async ({ page }) => {
    const { path, bundle } = await firstWorkout(page);
    const stored = async () => ((await (await page.request.get(`/api/workouts/plan/${bundle.key}`)).json()) as Bundle).log;
    const setsOf = (session: Session | null) => session?.exercises[0]?.sets ?? [];
    await page.goto(path);
    await main(page).tap();
    await expect.poll(async () => setsOf(await stored()).length).toBe(1);

    // The phone loses its connection to the server and logs another set.
    const lost = (url: URL) => url.pathname.startsWith("/api/workouts/");
    await page.route(lost, (route) => route.abort());
    await main(page).tap();
    await expect(page.getByRole("button", { name: /^Finish set 2/ })).toHaveCount(0);
    await page.waitForTimeout(1500);

    // Meanwhile the first set is corrected on another device.
    const other = (await stored())!;
    expect(setsOf(other)).toHaveLength(1);
    const first = other.exercises[0]!;
    const corrected: Session = { ...other, editedAt: new Date().toISOString(), exercises: [{ ...first, sets: [{ ...first.sets[0]!, amount: 3 }] }, ...other.exercises.slice(1)] };
    expect((await page.request.put(`/api/workouts/${other.id}`, { data: corrected, headers: { "X-Owner": bundle.owner } })).ok()).toBe(true);

    await page.unroute(lost);
    await page.goto("/today");
    await expect.poll(async () => setsOf(await stored()).length).toBe(2);
    expect(setsOf(await stored())[0]!.amount).toBe(3);
  });

  test("an open workout takes over a correction made elsewhere", async ({ page }) => {
    const { path, bundle } = await firstWorkout(page);
    const stored = async () => ((await (await page.request.get(`/api/workouts/plan/${bundle.key}`)).json()) as Bundle).log;
    const setsOf = (session: Session | null) => session?.exercises[0]?.sets ?? [];
    await page.goto(path);
    await main(page).tap();
    await expect.poll(async () => setsOf(await stored()).length).toBe(1);
    const lost = (url: URL) => url.pathname.startsWith("/api/workouts/");
    await page.route(lost, (route) => route.abort());
    await main(page).tap();
    await expect(page.getByRole("button", { name: /^Finish set 2/ })).toHaveCount(0);
    await page.waitForTimeout(1500);
    const other = (await stored())!;
    const first = other.exercises[0]!;
    const corrected: Session = { ...other, editedAt: new Date().toISOString(), exercises: [{ ...first, sets: [{ ...first.sets[0]!, amount: 3 }] }, ...other.exercises.slice(1)] };
    expect((await page.request.put(`/api/workouts/${other.id}`, { data: corrected, headers: { "X-Owner": bundle.owner } })).ok()).toBe(true);

    // The player stays open while both are put together, and the next set must not undo it.
    await page.unroute(lost);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect.poll(async () => setsOf(await stored()).length).toBe(2);
    const all = async () => (await stored())!.exercises.flatMap(({ sets }) => sets);
    // The first exercise may have only two sets, and then the next one comes first.
    const next = page.getByRole("button", { name: /^Next: / });
    if (await next.isVisible()) await next.tap();
    await main(page).tap();
    await expect.poll(async () => (await all()).length).toBe(3);
    expect(setsOf(await stored())[0]!.amount).toBe(3);
  });
});

test("when everything here is too heavy, the plan and the player say so without a number", async ({ page }) => {
  const { path, bundle } = await firstWorkout(page);
  const { name } = bundle.exercises.find((item) => item.loadType === "band" && !item.timed)!;
  // A light band from somewhere else, when the only one here is many times stronger.
  await trainedBefore(page, bundle, 7, { loadKg: () => 5 });
  const reason = /too heavy for this one\. Swap it for today\./;
  await page.goto(`/plan/${bundle.key}`);
  const row = page.locator("details").filter({ has: page.locator("summary", { hasText: name }) });
  await row.locator("summary").tap();
  await expect(row.getByText(reason)).toBeVisible();
  await expect(row.getByText(/Start with/)).toHaveCount(0);

  await page.goto(path);
  await page.getByRole("button", { name: /^Exercise 1 of/ }).tap();
  await page.locator("dialog[open]").getByRole("button", { name: new RegExp(name) }).tap();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText(reason)).toBeVisible();
  await expect(page.getByText(/Range \d/)).toHaveCount(0);
});

test("a harder exercise is offered, applied only on request, and can be undone", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  for (const days of [9, 6, 3]) await trainedBefore(page, bundle, days, { top: true });
  await page.goto(`/plan/${bundle.key}`);
  const offer = page.getByRole("region", { name: "A harder exercise" }).first();
  await expect(offer).toBeVisible();
  const names = await offer.locator("li .font-semibold.leading-snug").allInnerTexts();
  expect(names).toHaveLength(2);
  const rows = page.locator("summary");
  await expect(rows.filter({ has: page.getByText(names[0]!, { exact: true }) })).toHaveCount(1);
  await offer.getByRole("button", { name: "Apply" }).tap();
  await expect(rows.filter({ has: page.getByText(names[1]!, { exact: true }) }).first()).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).first().tap();
  await expect(rows.filter({ has: page.getByText(names[0]!, { exact: true }) }).first()).toBeVisible();
});

test("the calendar shows what was done and opens it", async ({ page }) => {
  const { bundle } = await firstWorkout(page);
  const { day, title } = await trainedBefore(page, bundle, 3);
  await page.goto("/progress");
  const name = new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "long" });
  if (day.slice(0, 7) !== dayBefore(0).slice(0, 7)) await page.getByRole("button", { name: "Month before" }).tap();
  await page.getByRole("button", { name: new RegExp(`${name}.*Done`, "i") }).tap();
  const link = page.getByRole("link", { name: new RegExp(`${title}.*Done`) });
  await link.tap();
  await expect(page.getByText("Completed.")).toBeVisible();
});

test("log a weight, correct it, and delete it", async ({ page }) => {
  await page.goto("/progress");
  await page.getByRole("link", { name: "Weight and waist" }).tap();
  await expect(page.getByRole("heading", { level: 1, name: "Weight and waist" })).toBeVisible();
  // The weight from setup is today's entry, and an earlier day must not replace it.
  await expect(page.getByRole("button", { name: /^58 kg/ })).toBeVisible();
  await page.getByRole("button", { name: "Log another day" }).tap();
  const sheet = page.locator("dialog[open]");
  await sheet.getByRole("textbox", { name: "weight" }).fill("58.4");
  await sheet.getByText("Waist and body fat").tap();
  await sheet.getByLabel("Waist").fill("78");
  await sheet.getByRole("button", { name: "Save" }).tap();
  const entry = page.getByRole("button", { name: /58\.4 kg, waist 78 cm/ });
  await expect(entry).toBeVisible();
  await expect(page.getByRole("button", { name: /^58 kg/ })).toBeVisible();

  await entry.tap();
  await sheet.getByRole("textbox", { name: "weight" }).fill("57.9");
  await sheet.getByRole("button", { name: "Save" }).tap();
  const corrected = page.getByRole("button", { name: /57\.9 kg, waist 78 cm/ });
  await expect(corrected).toBeVisible();
  await expect(entry).toHaveCount(0);

  await corrected.tap();
  await sheet.getByRole("button", { name: "Delete this entry" }).tap();
  await sheet.getByRole("button", { name: "Tap again to delete" }).tap();
  await expect(corrected).toHaveCount(0);
});

test("add two photos, compare them, and delete one for good", async ({ page, browser }) => {
  await page.goto("/progress/photos");
  const sheet = page.locator("dialog[open]");
  const add = async (colour: string, day: string) => {
    const before = await page.getByRole("button", { name: /^Front, / }).count();
    await page.getByRole("button", { name: "Add a photo" }).tap();
    await sheet.getByLabel("Day").fill(day);
    await sheet.locator("input[type=file]").setInputFiles({ name: "made-up.png", mimeType: "image/png", buffer: await picture(page, colour) });
    await sheet.getByRole("button", { name: "Save photo" }).tap();
    await expect(page.getByRole("button", { name: /^Front, / })).toHaveCount(before + 1);
    await expect(sheet).toHaveCount(0);
  };
  await add("#7d8a99", dayBefore(28));
  await expect(page.getByRole("heading", { name: "Compare" })).toHaveCount(0);
  await add("#99897d", dayBefore(0));
  const compare = page.getByRole("region", { name: "Compare" });
  await expect(compare.getByRole("img")).toHaveCount(2);
  await expect(compare.getByText("4 weeks apart")).toBeVisible();
  const loaded = () => compare.getByRole("img").evaluateAll((all) => (all as HTMLImageElement[]).every((one) => one.complete && one.naturalWidth > 0));
  await expect.poll(loaded).toBe(true);

  const src = (await compare.getByRole("img").first().getAttribute("src"))!;
  expect((await page.request.get(src)).status()).toBe(200);
  const stranger = await browser.newContext();
  expect((await stranger.request.get(new URL(src, page.url()).href)).status()).not.toBe(200);
  await stranger.close();

  await page.getByRole("button", { name: /^Front, / }).last().tap();
  await sheet.getByRole("button", { name: "Delete this photo" }).tap();
  await sheet.getByRole("button", { name: "Tap again to delete for good" }).tap();
  await expect(page.getByRole("button", { name: /^Front, / })).toHaveCount(1);
  expect((await page.request.get(src)).status()).toBe(404);
});

test("the question, the saved screen and the entry sheet are accessible", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const check = async (name: string) => {
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target).join(", ")}`)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), name).toBeLessThanOrEqual(0);
  };
  const workout = await firstWorkout(page);
  await trainedBefore(page, workout.bundle, 7);
  const { load, odd } = await openWeighted(page, workout);
  await page.getByRole("textbox", { name: "weight" }).fill(`${odd}`);
  await main(page).tap();
  await expect(page.getByText(`${odd} kg? That looks like a typo.`)).toBeVisible();
  await check("question");
  await page.getByRole("button", { name: `I meant ${load} kg` }).tap();
  await finishEarly(page);
  await expect(page.getByRole("heading", { name: /new record/ })).toBeVisible();
  await check("saved");
  await page.goto("/progress/body");
  await page.getByRole("button", { name: /^(Log your weight|Change today's entry)$/ }).tap();
  await expect(page.locator("dialog[open]")).toBeVisible();
  await check("entry");
});
