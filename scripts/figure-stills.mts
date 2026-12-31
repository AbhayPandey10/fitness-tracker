// Draws the still that stands in while each live figure loads. Usage: npx tsx scripts/figure-stills.mts [id...], all of them without ids.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";
import { LIVE, stillOf } from "../src/features/exercises/figure/live";
import { partsOf } from "../src/features/exercises/muscle-map";
import { parseExercises } from "../src/features/exercises/parse";

const exercises = ["lower", "upper"].flatMap((half) => parseExercises(readFileSync(`prisma/data/exercises-${half}.txt`, "utf8")));
const page = `import { Stage } from "./src/features/exercises/figure/stage";
import { MOVES } from "./src/features/exercises/figure/moves";
window.stage = Stage.open().then((stage) => { document.body.append(stage.canvas); return stage; });
window.draw = async (id, muscles, dark) => { const stage = await window.stage; stage.show(MOVES[id], muscles); stage.size(400, 400); stage.theme(dark); await new Promise((done) => requestAnimationFrame(() => { stage.seek(0); done(); })); };`;
const { outputFiles } = await build({ stdin: { contents: page, resolveDir: "." }, bundle: true, write: false, format: "esm" });
const server = createServer((request, response) => {
  const path = new URL(request.url!, "http://local").pathname;
  if (path === "/page.js") response.setHeader("content-type", "text/javascript").end(outputFiles[0]!.text);
  else if (path.startsWith("/figures/model/body.")) response.end(readFileSync(`public${path}`));
  else response.setHeader("content-type", "text/html").end("<style>body{margin:0}canvas{display:block;width:400px;height:400px}</style><body><script type=module src=/page.js></script>");
}).listen(0);
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist"] });
const tab = await browser.newPage({ viewport: { width: 400, height: 400 }, deviceScaleFactor: 2 });
await tab.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
const named = process.argv.slice(2);
for (const id of LIVE.filter((one) => !named.length || named.includes(one))) {
  const { primary, secondary } = exercises.find((exercise) => exercise.id === id)!;
  for (const dark of [false, true]) {
    await tab.evaluate(([name, muscles, night]) => (window as unknown as { draw: (...all: unknown[]) => Promise<void> }).draw(name, muscles, night), [id, { main: partsOf(primary), help: partsOf(secondary) }, dark] as const);
    await sharp(await tab.screenshot({ omitBackground: true })).webp({ quality: 82 }).toFile(`public${stillOf(id, dark).split("?")[0]}`);
  }
  console.log(id);
}
await browser.close();
server.close();
