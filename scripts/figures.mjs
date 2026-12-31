// Makes close-cropped pictures of each exercise's finish position. Run after adding a strip: node scripts/figures.mjs
// Exercises with a live figure get theirs from scripts/figure-pictures.mts, so they are left alone here.
import { mkdirSync, readdirSync } from "node:fs";
import sharp from "sharp";

const from = "public/figures/exercises";
const live = new Set(readdirSync("public/figures/model").map((file) => file.replace(/(-dark)?\.webp$/, "")));
const sizes = { small: 200, large: 640 };
for (const name of Object.keys(sizes)) mkdirSync(`${from}/${name}`, { recursive: true });

/** The box around everything solid. Soft floor shadows are ignored, so the person fills the frame. */
async function box(image) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let [left, top, right, bottom] = [info.width, info.height, 0, 0];
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 200) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  return { left, top, width: right - left + 1, height: bottom - top + 1 };
}

/** The strips have hard grey floor shadows and duller whites than the live figure. Here the shadow becomes soft and light, and the whites a little brighter. */
async function soften(image) {
  const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const raw = { width: info.width, height: info.height, channels: 4 };
  const shadow = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    shadow[i + 3] = alpha < 200 ? alpha * 0.6 : 0;
    // The shadow is about a quarter solid. Everything clearer than that belongs to it, not to the person.
    data[i + 3] = Math.max(0, Math.min(255, (alpha - 80) * 1.46));
    for (let part = 0; part < 3; part++) data[i + part] = 255 * (data[i + part] / 255) ** 0.84;
  }
  const soft = await sharp(shadow, { raw }).blur(info.width / 60).png().toBuffer();
  return sharp(soft).composite([{ input: await sharp(data, { raw }).png().toBuffer() }]).png().toBuffer();
}

await Promise.all(
  readdirSync(from).filter((file) => file.endsWith(".webp") && !live.has(file.replace(".webp", ""))).map(async (file) => {
    const { width, height } = await sharp(`${from}/${file}`).metadata();
    const frames = Math.round(width / height);
    const last = await sharp(`${from}/${file}`).extract({ left: (frames - 1) * height, top: 0, width: height, height }).png().toBuffer();
    const tight = await box(last);
    // Room around the person, so the shadow can fade out instead of ending at a cut.
    const room = Math.round(Math.max(tight.width, tight.height) * 0.08);
    const wide = await sharp(await soften(last)).extend({ top: room, bottom: room, left: room, right: room, background: "#0000" }).png().toBuffer();
    const { data, info } = await sharp(wide).extract({ left: tight.left, top: tight.top, width: tight.width + room * 2, height: tight.height + room * 2 }).raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) data[(y * info.width + x) * 4 + 3] *= Math.min(1, Math.min(x, y, info.width - 1 - x, info.height - 1 - y) / room);
    }
    const crop = await sharp(data, { raw: info }).png().toBuffer();
    for (const [name, size] of Object.entries(sizes)) await sharp(crop).resize(size, size, { fit: "contain", background: "#0000" }).webp({ quality: 80 }).toFile(`${from}/${name}/${file}`);
  }),
);
