// Draws the app icon in every size it is needed. Run after changing the mark: node scripts/icons.mjs
import sharp from "sharp";

const art = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><radialGradient id="g" cx=".5" cy=".3" r=".8"><stop stop-color="#ffffff"/><stop offset="1" stop-color="#d9d8d5"/></radialGradient>
<linearGradient id="i" x2="0" y2="1"><stop stop-color="#3a3c41"/><stop offset="1" stop-color="#141517"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#g)"/>
<g transform="translate(512 512) scale(${scale}) translate(-512 -512)" fill="url(#i)">
<path d="M160 268C262 226 380 240 482 300V800C430 742 398 690 372 620C338 528 256 400 160 268Z"/>
<path d="M864 268C762 226 644 240 542 300V800C594 742 626 690 652 620C686 528 768 400 864 268Z"/></g></svg>`;
const write = (name, size, scale) => sharp(Buffer.from(art(scale))).resize(size).png({ compressionLevel: 9 }).toFile(`public/icons/${name}.png`);
await Promise.all([write("icon-192", 192, 0.86), write("icon-512", 512, 0.86), write("icon-maskable-512", 512, 0.68), write("apple-touch-icon", 180, 0.8)]);
