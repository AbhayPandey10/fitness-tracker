import { expect, newEmail, PASSWORD, signIn, signUp, test } from "./helpers";

test("private pages and data need sign-in", async ({ page, request }) => {
  for (const path of ["/today", "/plan", "/diet", "/progress", "/coach", "/settings"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/sign-in$/);
  }
  expect((await request.get("/api/export")).status()).toBe(401);
});

test("sign up, move between tabs, sign out and back in", async ({ page }) => {
  const email = await signUp(page);
  for (const tab of ["Plan", "Diet", "Progress", "Coach", "Today"]) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: tab }).tap();
    await expect(page).toHaveURL(new RegExp(`/${tab.toLowerCase()}$`));
    await expect(page.getByRole("link", { name: tab, exact: true })).toHaveAttribute("aria-current", "page");
  }
  await page.getByRole("link", { name: "Settings" }).tap();
  await page.getByRole("button", { name: "Sign out" }).tap();
  await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
  await page.goto("/today");
  await expect(page).toHaveURL(/\/sign-in$/);
  await signIn(page, email);
  await expect(page).toHaveURL(/\/today$/);
});

test("clear messages for a wrong password and a used email", async ({ page, context }) => {
  const email = await signUp(page);
  await context.clearCookies();
  await signIn(page, email, "not the password");
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Sam");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("already an account")).toBeVisible();
});

test("passwords need at least 6 characters, checked on the server", async ({ page }) => {
  await page.goto("/sign-up");
  await expect(page.getByText("At least 6 characters")).toBeVisible();
  const send = (password: string) =>
    page.evaluate(
      async (body) => (await fetch("/api/auth/sign-up/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).status,
      { name: "Sam", email: newEmail(), password },
    );
  expect(await send("five5")).toBe(400);
  expect(await send("sixsix")).toBe(200);
});

test("repeated sign-in attempts are slowed down", async ({ page }) => {
  await page.goto("/sign-in");
  const statuses = await page.evaluate(async (email) => {
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      const response = await fetch("/api/auth/sign-in/email", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, password: "guess number one" }) });
      seen.push(response.status);
    }
    return seen;
  }, newEmail());
  expect(statuses).toContain(429);
});

test("settings are saved, and the export holds only my data", async ({ page, browser }) => {
  const email = await signUp(page);
  await page.goto("/settings");
  await page.getByLabel("Name").fill("Robin");
  await page.getByRole("radio", { name: "lb, ft" }).check();
  await page.getByLabel("Time zone").selectOption("Pacific/Auckland");
  await page.getByRole("button", { name: "Save changes" }).tap();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Name")).toHaveValue("Robin");
  await expect(page.getByRole("radio", { name: "lb, ft" })).toBeChecked();
  await expect(page.getByLabel("Time zone")).toHaveValue("Pacific/Auckland");

  const response = await page.request.get("/api/export");
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({ name: "Robin", email, profile: { units: "IMPERIAL" } });
  expect(text).not.toMatch(/password|token/i);

  const other = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": "10.9.8.7" } });
  const stranger = await other.newPage();
  await signUp(stranger);
  expect(await (await stranger.request.get("/api/export")).text()).not.toContain(email);
  await other.close();
});

test("the chosen theme stays after reloading", async ({ page }) => {
  await signUp(page);
  await page.goto("/settings");
  const background = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  await page.getByRole("radio", { name: "Dark" }).check();
  await expect.poll(background).toBe("rgb(11, 11, 12)");
  await page.reload();
  expect(await background()).toBe("rgb(11, 11, 12)");
  await expect(page.getByRole("radio", { name: "Dark" })).toBeChecked();
});

test("change password, then delete the account", async ({ page, context }) => {
  const email = await signUp(page);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Change password" }).tap();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Current password").fill("wrong password");
  await sheet.getByLabel("New password").fill("a brand new password");
  await sheet.getByRole("button", { name: "Change password" }).tap();
  await expect(sheet.getByText("isn't right")).toBeVisible();
  await sheet.getByLabel("Current password").fill(PASSWORD);
  await sheet.getByRole("button", { name: "Change password" }).tap();
  await expect(page.getByText("Password changed")).toBeVisible();

  await page.getByRole("button", { name: "Delete account" }).tap();
  await sheet.getByLabel("Your password").fill("a brand new password");
  await sheet.getByRole("button", { name: "Delete account and data" }).tap();
  await expect(page.getByRole("link", { name: "Create account" })).toBeVisible();
  await context.clearCookies();
  await signIn(page, email, "a brand new password");
  await expect(page.getByText("don't match")).toBeVisible();
});
