// Draws the still pictures of the live figure's body: the muscle map, the torso on the first pages, and the finish position of each live exercise for lists.
// Run after the model or its look changes: npx tsx scripts/figure-pictures.mts
// With `--lists [id...]` it draws only the list pictures, of those exercises or of all, for when an exercise becomes live or changes.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { build } from "esbuild";
import sharp from "sharp";
import { LIVE } from "../src/features/exercises/figure/live";
import { partsOf } from "../src/features/exercises/muscle-map";
import { parseExercises } from "../src/features/exercises/parse";

const PARTS = ["none", "chest", "fdelt", "sdelt", "rdelt", "biceps", "triceps", "traps", "midback", "lats", "lback", "abs", "obliques", "glutes", "quads", "hams", "calves", "forearms", "adductors"];
const page = `import { Stage } from "./src/features/exercises/figure/stage";
import { MOVES } from "./src/features/exercises/figure/moves";
const stand = (H, E, fd, extra = {}) => { const pose = { p: [0, 9.32, 0], th: 0, F: [1.55, 0.65, 0], K: [0.32, 0, 1], fp: 0, H, E, pn: [0, 0, 1], fd, open: 0.9, nk: 0, ...extra }; return { poses: [pose, pose], tempo: [1, 1, 1, 1], camera: [0, 3] }; };
const POSES = { map: stand([3.75, 8.75, 0.5], [0.9, 0.2, -0.5], [0.2, -1, 0.1]), hero: stand([3.0, 9.3, 0.5], [1, 0.1, -0.25], [-0.2, -1, 0.2], { pn: [-1, 0, 0] }) };
window.stage = Stage.open().then((stage) => { document.body.append(stage.canvas); return stage; });
window.draw = async ({ pose, around, main, help = [], dark = false, width, height, centre, distance }) => {
  const stage = await window.stage;
  Object.assign(stage.canvas.style, { width: width + "px", height: height + "px" });
  stage.size(width, height);
  stage.show({ ...POSES[pose], camera: [around, 3] }, { main, help });
  stage.floor.plane.visible = false;
  stage.centre.set(...centre);
  stage.distance = distance;
  stage.aim();
  stage.theme(dark);
  stage.seek(0);
  stage.body.uniforms.effort.value = 0.35;
  stage.draw();
};`;
const finish = `window.finish = async (id, muscles) => {
  const stage = await window.stage;
  Object.assign(stage.canvas.style, { width: "400px", height: "400px" });
  stage.size(400, 400);
  stage.show(MOVES[id], muscles);
  stage.floor.plane.visible = true;
  stage.theme(false);
  stage.seek(stage.peak);
};`;
const floor = `window.floor = async (on) => { const stage = await window.stage; stage.floor.plane.visible = on; stage.draw(); };`;
const { outputFiles } = await build({ stdin: { contents: page + finish + floor, resolveDir: "." }, bundle: true, write: false, format: "esm" });
const server = createServer((request, response) => {
  const path = new URL(request.url!, "http://local").pathname;
  if (path === "/page.js") response.setHeader("content-type", "text/javascript").end(outputFiles[0]!.text);
  else if (path.startsWith("/figures/model/body.")) response.end(readFileSync(`public${path}`));
  else response.setHeader("content-type", "text/html").end("<style>body{margin:0}canvas{display:block}</style><body><script type=module src=/page.js></script>");
}).listen(0);
const browser = await chromium.launch({ args: ["--ignore-gpu-blocklist"] });
const tab = await browser.newPage({ viewport: { width: 560, height: 600 }, deviceScaleFactor: 3 });
await tab.goto(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
type Shot = { pose: "map" | "hero"; around: number; main: string[]; help?: string[]; dark?: boolean; width: number; height: number; centre: number[]; distance: number };
const shoot = async (shot: Shot) => {
  await tab.evaluate((all) => (window as unknown as { draw: (shot: unknown) => Promise<void> }).draw(all), shot);
  return tab.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: shot.width, height: shot.height } });
};

const listsOnly = process.argv.includes("--lists");
const named = process.argv.slice(2).filter((word) => word !== "--lists");
if (!listsOnly) for (const dark of [false, true]) {
  const picture = await shoot({ pose: "hero", around: 180, main: ["lats", "midback", "traps", "rdelt"], help: ["triceps", "lback"], dark, width: 440, height: 540, centre: [0, 12.2, 0], distance: 30 });
  await sharp(picture).resize(880).webp({ quality: 84 }).toFile(`public/figures/torso-${dark ? "dark" : "soft"}.webp`);
}
const folder = mkdtempSync(join(tmpdir(), "muscles-"));
if (!listsOnly) for (const part of PARTS) for (const [side, around] of [["front", 0], ["back", 180]] as const) {
  await sharp(await shoot({ pose: "map", around, main: part === "none" ? [] : [part], width: 420, height: 420, centre: [0, 9.2, 0], distance: 62 })).png().toFile(join(folder, `${part}-${side}.png`));
}
const snap = async (floor: boolean) => {
  await tab.evaluate((on) => (window as unknown as { floor: (on: boolean) => Promise<void> }).floor(on), floor);
  return tab.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: 400, height: 400 } });
};
/** Crops to the figure. Its floor shadow reaches further, so that fades out before the edge instead of ending in a line. */
async function cutOut(whole: Buffer, bare: Buffer) {
  const [{ data, info }, figure] = await Promise.all([sharp(whole).ensureAlpha().raw().toBuffer({ resolveWithObject: true }), sharp(bare).ensureAlpha().raw().toBuffer()]);
  const { width, height } = info;
  const box = { left: width, right: 0, top: height, bottom: 0 };
  for (let i = 0; i < width * height; i++) {
    if (figure[i * 4 + 3]! < 60) continue;
    const [x, y] = [i % width, Math.floor(i / width)];
    [box.left, box.right, box.top, box.bottom] = [Math.min(box.left, x), Math.max(box.right, x), Math.min(box.top, y), Math.max(box.bottom, y)];
  }
  const room = 40;
  const [left, top] = [Math.max(0, box.left - room), Math.max(0, box.top - room)];
  const [right, bottom] = [Math.min(width - 1, box.right + room), Math.min(height - 1, box.bottom + room)];
  for (let i = 0; i < width * height; i++) {
    const [x, y] = [i % width, Math.floor(i / width)];
    const inside = Math.min(x - left, right - x, y - top, bottom - y) / room;
    const own = figure[i * 4 + 3]!;
    data[i * 4 + 3] = Math.round(own + (data[i * 4 + 3]! - own) * Math.max(0, Math.min(1, inside)));
  }
  return sharp(data, { raw: { width, height, channels: 4 } }).extract({ left, top, width: right - left + 1, height: bottom - top + 1 }).png().toBuffer();
}
const exercises = ["lower", "upper"].flatMap((half) => parseExercises(readFileSync(`prisma/data/exercises-${half}.txt`, "utf8")));
for (const id of LIVE.filter((one) => !named.length || named.includes(one))) {
  const { primary, secondary } = exercises.find((exercise) => exercise.id === id)!;
  await tab.evaluate(([name, muscles]) => (window as unknown as { finish: (...all: unknown[]) => Promise<void> }).finish(name, muscles), [id, { main: partsOf(primary), help: partsOf(secondary) }] as const);
  const person = await cutOut(await snap(true), await snap(false));
  for (const [name, size] of [["small", 200], ["large", 640]] as const) {
    const edge = Math.round(size * 0.04);
    await sharp(person).resize(size - edge * 2, size - edge * 2, { fit: "contain", background: "#0000" }).extend({ top: edge, bottom: edge, left: edge, right: edge, background: "#0000" }).webp({ quality: 82 }).toFile(`public/figures/exercises/${name}/${id}.webp`);
  }
}
await browser.close();
server.close();
if (!listsOnly) execFileSync(process.execPath, ["scripts/muscle-map.mjs", folder], { stdio: "inherit" });
rmSync(folder, { recursive: true });
