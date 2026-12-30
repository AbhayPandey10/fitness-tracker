// Serves only the design prototypes, on this computer and to phones on the same Wi-Fi.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";

const root = resolve("design/directions");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain" };
const index = `<!doctype html><meta name="viewport" content="width=device-width"><title>Design directions</title><body style="font:22px/1.5 system-ui;padding:24px">${["atlas", "interval", "tape"].map((n) => `<p><a href="/${n}.html">${n}</a>`).join("")}`;
createServer(async (request, response) => {
  try {
    const path = decodeURIComponent(new URL(request.url, "http://local").pathname);
    if (path === "/") return response.writeHead(200, { "content-type": types[".html"] }).end(index);
    const file = normalize(join(root, path));
    if (!file.startsWith(root + sep)) throw new Error("outside");
    const body = await readFile(file);
    response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(4100, () => {
  console.log("http://localhost:4100");
  for (const list of Object.values(networkInterfaces())) for (const net of list) if (net.family === "IPv4" && !net.internal) console.log(`Phone on the same Wi-Fi: http://${net.address}:4100`);
});
