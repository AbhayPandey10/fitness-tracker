import { readFileSync } from "node:fs";
import vm from "node:vm";
import { expect, it } from "vitest";

/** Runs the real service worker against a small stand-in for the browser's store. */
function worker(stored: string[]) {
  const site = "http://app";
  const entries = new Map(stored.map((path) => [site + path, "file"] as [string, unknown]));
  const listeners: Record<string, (event: unknown) => void> = {};
  const address = (item: string | { url: string }) => (typeof item === "string" ? new URL(item, site).href : item.url);
  const cache = {
    match: async (item: string) => entries.get(address(item)),
    add: async (item: string) => void entries.set(address(item), "file"),
    put: async (item: string, value: unknown) => void entries.set(address(item), value),
    delete: async (item: { url: string }) => entries.delete(address(item)),
    keys: async () => [...entries.keys()].map((url) => ({ url })),
  };
  const self = { location: { origin: site }, addEventListener: (name: string, listener: (event: unknown) => void) => { listeners[name] = listener; } };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL, Map, Set, caches: { open: async () => cache }, fetch: async () => new Response("") });
  return {
    renew: async () => { let work: unknown; listeners.message!({ data: "keep-workout-page", waitUntil: (promise: unknown) => { work = promise; } }); await work; },
    figures: () => [...entries.keys()].map((url) => url.slice(site.length)).filter((path) => path.startsWith("/figures/")).sort(),
  };
}

it.each([
  ["the newer was stored last", ["/figures/model/body.bin?v=9", "/figures/model/body.bin?v=10"]],
  ["an old open page stored the older again", ["/figures/model/body.bin?v=10", "/figures/model/body.bin?v=9"]],
  ["one is from before versions", ["/figures/model/body.bin", "/figures/model/body.bin?v=8", "/figures/model/body.bin?v=10"]],
])("keeps only the highest version of a figure file when %s", async (_, files) => {
  const phone = worker([...files, "/figures/model/body.json?v=10", "/figures/muscles/quads.webp"]);
  await phone.renew();
  expect(phone.figures()).toEqual(["/figures/model/body.bin?v=10", "/figures/model/body.json?v=10", "/figures/muscles/quads.webp"]);
});
