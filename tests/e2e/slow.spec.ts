import type { Page } from "@playwright/test";
import { expect, signUp, test } from "./helpers";

/** Holds back every script, like a weak phone connection, until the returned function is called. */
async function holdScripts(page: Page) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await gate;
    await route.continue();
  });
  return release;
}

test("details typed before the page finishes loading are kept and saved", async ({ page }) => {
  await signUp(page);
  const release = await holdScripts(page);
  await page.goto("/settings", { waitUntil: "commit" });
  await page.getByLabel("Name").fill("Robin");
  await page.getByRole("radio", { name: "lb, ft" }).check();
  release();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const saved = await (await page.request.get("/api/export")).json();
  expect(saved).toMatchObject({ name: "Robin", profile: { units: "IMPERIAL" } });
});

test("signing in before the page finishes loading never puts the password in the address", async ({ page }) => {
  const release = await holdScripts(page);
  await page.goto("/sign-in", { waitUntil: "commit" });
  await page.getByLabel("Email").fill("someone@example.com");
  await page.getByLabel("Password").fill("a private password");
  await page.getByLabel("Password").press("Enter", { noWaitAfter: true });
  await page.waitForTimeout(1000);
  expect(page.url()).not.toContain("password");
  release();
  await expect(page.getByLabel("Password")).toHaveValue("a private password");
});
