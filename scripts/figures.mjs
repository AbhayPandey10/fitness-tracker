// Makes small start-and-finish pictures from the exercise strips, for lists. Run after adding a strip: node scripts/figures.mjs
import { mkdirSync, readdirSync } from "node:fs";
import sharp from "sharp";

const from = "public/figures/exercises";
const to = `${from}/small`;
const SIZE = 220;
mkdirSync(to, { recursive: true });
await Promise.all(
  readdirSync(from).filter((file) => file.endsWith(".webp")).map(async (file) => {
    const { width, height } = await sharp(`${from}/${file}`).metadata();
    const frames = Math.round(width / height);
    const frame = (index) => sharp(`${from}/${file}`).extract({ left: index * height, top: 0, width: height, height }).resize(SIZE).toBuffer();
    const pictures = await Promise.all(frames > 1 ? [frame(0), frame(frames - 1)] : [frame(0)]);
    await sharp({ create: { width: SIZE * pictures.length, height: SIZE, channels: 4, background: "#0000" } })
      .composite(pictures.map((input, index) => ({ input, left: index * SIZE, top: 0 })))
      .webp({ quality: 78 })
      .toFile(`${to}/${file}`);
  }),
);
