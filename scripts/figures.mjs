// Makes close-cropped pictures of each exercise's finish position. Run after adding a strip: node scripts/figures.mjs
import { mkdirSync, readdirSync } from "node:fs";
import sharp from "sharp";

const from = "public/figures/exercises";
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

await Promise.all(
  readdirSync(from).filter((file) => file.endsWith(".webp")).map(async (file) => {
    const { width, height } = await sharp(`${from}/${file}`).metadata();
    const frames = Math.round(width / height);
    const last = await sharp(`${from}/${file}`).extract({ left: (frames - 1) * height, top: 0, width: height, height }).png().toBuffer();
    const crop = await sharp(last).extract(await box(last)).png().toBuffer();
    for (const [name, size] of Object.entries(sizes)) {
      const edge = Math.round(size * 0.07);
      await sharp(crop)
        .resize(size - edge * 2, size - edge * 2, { fit: "contain", background: "#0000" })
        .extend({ top: edge, bottom: edge, left: edge, right: edge, background: "#0000" })
        .webp({ quality: 80 })
        .toFile(`${from}/${name}/${file}`);
    }
  }),
);
