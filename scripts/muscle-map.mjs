// Builds the muscle map from front and back renders: one grey body, and one see-through red layer for each muscle.
// Usage: node scripts/muscle-map.mjs <folder with none-front.png, chest-front.png and so on>
import { mkdirSync, readdirSync } from "node:fs";
import sharp from "sharp";

const from = process.argv[2];
const to = "public/figures/muscles";
mkdirSync(to, { recursive: true });
/** Front and back side by side. */
const pair = async (name) => {
  const views = [`${from}/${name}-front.png`, `${from}/${name}-back.png`];
  const { width, height } = await sharp(views[0]).metadata();
  return sharp({ create: { width: width * 2, height, channels: 4, background: "#0000" } }).composite(views.map((input, index) => ({ input, left: index * width, top: 0 }))).raw().toBuffer({ resolveWithObject: true });
};
/** The model tags a few specks on the far side of the body with these muscles. */
const BACK_ONLY = new Set(["midback", "hams"]);
const base = await pair("none");
const raw = { width: base.info.width, height: base.info.height, channels: 4 };
const half = raw.width / 2;
/** One crop for both views, so the body fills the picture and every layer lines up. */
const box = { left: half, right: 0, top: raw.height, bottom: 0 };
for (let y = 0; y < raw.height; y++) {
  for (let x = 0; x < raw.width; x++) {
    if (base.data[(y * raw.width + x) * 4 + 3] < 40) continue;
    box.left = Math.min(box.left, x % half);
    box.right = Math.max(box.right, x % half);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  }
}
const size = { left: box.left - 4, top: box.top - 4, width: box.right - box.left + 9, height: box.bottom - box.top + 9 };
const save = async (data, name, options) => {
  const views = await Promise.all([0, half].map((shift) => sharp(data, { raw }).extract({ ...size, left: size.left + shift }).png().toBuffer()));
  await sharp({ create: { width: size.width * 2, height: size.height, channels: 4, background: "#0000" } }).composite(views.map((input, index) => ({ input, left: index * size.width, top: 0 }))).webp(options).toFile(`${to}/${name}.webp`);
};
await save(base.data, "body", { quality: 82 });
console.log(`Each picture is ${size.width * 2} by ${size.height}`);

const names = [...new Set(readdirSync(from).map((file) => file.replace(/-(front|back)\.png$/, "")))].filter((name) => name !== "none");
await Promise.all(names.map(async (name) => {
  const { data } = await pair(name);
  for (let i = 0; i < data.length; i += 4) {
    const change = Math.max(...[0, 1, 2].map((part) => Math.abs(data[i + part] - base.data[i + part])));
    const isFront = (i / 4) % raw.width < half;
    data[i + 3] = isFront && BACK_ONLY.has(name) ? 0 : Math.min(255, Math.max(0, (change - 6) * 9)) * (base.data[i + 3] / 255);
  }
  await save(data, name, { quality: 78, alphaQuality: 80 });
}));
