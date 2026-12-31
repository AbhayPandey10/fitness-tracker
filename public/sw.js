// Keeps static files for speed, the empty workout page so it opens without a connection, and a clear offline page.
// Signed-in pages and API replies are never stored here. Workouts live in the browser's own database instead.
const CACHE = "static-v2";
const OFFLINE = "/offline";
const WORKOUT = "/workout";
const isStatic = (path) => path.startsWith("/_next/static/") || path.startsWith("/figures/") || path.startsWith("/icons/");

/** Stores a page together with every script, style and font it names. */
async function keepPage(path) {
  const cache = await caches.open(CACHE);
  const response = await fetch(path, { cache: "no-store" });
  if (!response.ok || response.redirected) return;
  const html = await response.clone().text();
  const files = new Set([...html.matchAll(/static\/(?:chunks|css|media)\/[^"'\\\s?)]+/g)].map(([file]) => `/_next/${file}`));
  await Promise.all([...files].map(async (file) => (await cache.match(file)) ?? cache.add(file).catch(() => {})));
  // Last, so a stored page always has its files.
  await cache.put(path, response);
}

/** Drops older versions of a figure file once a newer one is here. An old open page may store its version last, so the number decides. */
async function dropOldFigures() {
  const cache = await caches.open(CACHE);
  const newest = new Map();
  for (const request of await cache.keys()) {
    const { pathname, searchParams } = new URL(request.url);
    if (!pathname.startsWith("/figures/")) continue;
    const version = Number(searchParams.get("v"));
    const other = newest.get(pathname);
    if (other) await cache.delete(other.version > version ? request : other.request);
    if (!other || other.version <= version) newest.set(pathname, { version, request });
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(Promise.all([keepPage(OFFLINE), keepPage(WORKOUT)]).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});
// Sent from the Today screen, so the stored pages match the newest version of the app.
self.addEventListener("message", (event) => {
  if (event.data === "keep-workout-page") event.waitUntil(Promise.all([keepPage(OFFLINE), keepPage(WORKOUT)]).then(dropOldFigures).catch(() => {}));
});

/** A weak signal must not leave someone waiting mid-workout. */
async function openWorkout(request) {
  const stored = await caches.match(WORKOUT);
  if (!stored) return fetch(request).catch(() => caches.match(OFFLINE));
  const slow = new Promise((resolve) => setTimeout(() => resolve(stored), 2500));
  return Promise.race([fetch(request).then((response) => (response.ok ? response : stored)).catch(() => stored), slow]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    event.respondWith(url.pathname === WORKOUT ? openWorkout(request) : fetch(request).catch(() => caches.match(OFFLINE)));
  } else if (isStatic(url.pathname)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
            }
            return response;
          }),
      ),
    );
  }
});
