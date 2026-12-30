// Serves only the design prototypes, on this computer and to phones on the same Wi-Fi.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";

const root = resolve("design/directions");
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".webp": "image/webp", ".woff2": "font/woff2", ".txt": "text/plain" };
const directions = [
  ["studio", "Studio", "Your body, lit like a product shot"],
  ["porcelain", "Porcelain", "Soft light, real depth, dial-in numbers"],
  ["chronograph", "Chronograph", "A sports watch for training"],
  ["atlas", "Atlas", "Your workout as an anatomy plate"],
  ["interval", "Interval", "The whole screen is the rest timer"],
  ["tape", "Tape", "Your day on one measuring tape"],
];
const index = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Design directions</title>
<style>body{margin:0;padding:24px;background:#cfd3d3;color:#15191a;font:17px/1.4 system-ui}section{margin-bottom:40px}h1{font-size:28px;margin:0}p{margin:4px 0 14px}a{color:inherit;display:inline-block;padding:11px 0}
.row{display:flex;flex-wrap:wrap;gap:24px}iframe{width:390px;height:844px;max-width:100%;border:0;border-radius:22px;background:#fff}@media(max-width:600px){.row{display:none}}</style>
${directions.map(([file, name, idea], i) => `${i === 3 ? "<h2>First round, for comparison</h2>" : ""}<section><h1>${i < 3 ? `${i + 1}. ` : ""}${name}</h1><p>${idea}. <a href="/${file}.html">Open full screen</a></p><div class="row"><iframe title="${name}, Today" src="/${file}.html"></iframe><iframe title="${name}, workout player" src="/${file}.html#player"></iframe></div></section>`).join("")}`;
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
