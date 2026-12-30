import { expect, signUp, test } from "./helpers";

test("the app can be installed", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest).toMatchObject({ display: "standalone", start_url: "/today" });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok(), icon.src).toBe(true);
});

test("losing the connection shows a clear page and stores nothing private", async ({ page, context, browserName }) => {
  await signUp(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  const stored = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const key of await caches.keys()) for (const entry of await (await caches.open(key)).keys()) urls.push(new URL(entry.url).pathname);
    return urls;
  });
  expect(stored).toContain("/offline");
  expect(stored.filter((path) => !/^\/(offline$|workout$|_next\/static\/|figures\/|icons\/)/.test(path))).toEqual([]);
  test.skip(browserName === "webkit", "Playwright cannot take WebKit offline with a service worker");
  await context.setOffline(true);
  await page.goto("/plan");
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
});
