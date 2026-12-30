// Shapes the plain head of the full model: strong jaw, chin, brow and cheekbones, and a short swept haircut with real volume.
// Not modelled on anyone. Units are decimetres; x is the side, y up, z forward.
const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (a, b, t) => { const s = clamp((t - a) / (b - a)); return s * s * (3 - 2 * s); };
const bump = (x, y, z, [cx, cy, cz], [rx, ry, rz]) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2));
const hash = (n) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const wave = (t) => { const i = Math.floor(t); const f = t - i; const s = f * f * (3 - 2 * f); return hash(i) * (1 - s) + hash(i + 1) * s; };

/** Where, how wide, and which way each part of the face moves. Small steps: the plain head already has good bones. */
const FACE = [
  { at: [0.57, 7.42, 0.9], size: [0.2, 0.16, 0.26], by: [0.015, -0.04, 0] }, // corner of the jaw
  { at: [0.15, 7.03, 1.45], size: [0.15, 0.13, 0.25], by: [0.045, -0.015, 0.07] }, // chin
  { at: [0, 7.03, 1.5], size: [0.12, 0.12, 0.24], by: [0, -0.012, 0.055] },
  { at: [0.6, 8.0, 1.12], size: [0.17, 0.12, 0.26], by: [0.03, 0.01, 0.035] }, // cheekbone
  { at: [0.5, 7.62, 1.25], size: [0.17, 0.17, 0.26], by: [-0.018, 0, -0.006] }, // softer hollow under it
  { at: [0.3, 8.41, 1.5], size: [0.24, 0.075, 0.2], by: [0, -0.03, 0.05] }, // brow
  { at: [0.12, 7.88, 1.68], size: [0.1, 0.16, 0.2], by: [-0.018, 0, 0] }, // narrower nose
  { at: [0, 7.4, 1.6], size: [0.2, 0.05, 0.16], by: [0, -0.004, 0.018] }, // lower lip
];

/** The head is a little smaller than the source, for an athletic build about seven and a half heads tall. */
export const HEAD = { size: 0.93, drop: 0.13, y: 6.6, z: 0.6 };
/** Shortens the long lower face, narrows it towards the chin, then sizes the whole head. Works on neck, skin and eyes alike, so nothing separates. */
export function placeHead([x, y, z]) {
  const front = smooth(0.55, 1.0, z);
  const narrow = 1 - 0.065 * smooth(7.85, 7.1, y) * smooth(6.5, 6.95, y) * (0.45 + 0.55 * front);
  const lift = y > 6.95 ? 0.12 * Math.max(0, 7.78 - y) : 0.0996 * smooth(6.1, 6.95, y);
  const size = 1 - (1 - HEAD.size) * smooth(6.4, 7.1, y);
  return [x * narrow * size, HEAD.y + (y + lift - HEAD.y) * size - HEAD.drop * smooth(5.95, 7, y), HEAD.z + (z - HEAD.z) * size];
}

/** The lowest point of the hair: over the forehead, down to a sideburn, up around the ear, down to the nape. */
const LINE = [[-0.6, 7.72], [0.0, 7.76], [0.24, 8.3], [0.56, 8.38], [0.72, 8.1], [0.84, 8.12], [1.0, 8.5], [1.16, 8.8], [1.34, 8.86], [2, 8.86]];
function hairline(x, z) {
  const i = Math.max(1, LINE.findIndex(([at]) => at >= z));
  const [[z0, y0], [z1, y1]] = [LINE[i - 1], LINE[i]];
  return y0 + (y1 - y0) * smooth(z0, z1, z) + (z > 1 ? 0.05 * bump(x, 0, 0, [0.46, 0, 0], [0.13, 1, 1]) : 0);
}

/** Moves head points in place and returns how much hair each has, 0 to 1. */
export function shapeHead(position, normal, isSkin, count) {
  const hair = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    let [x, y, z] = [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    if (y < 6 || Math.abs(x) > 1.3) continue;
    const side = Math.sign(x) || 1;
    // A thicker neck, blended into the shoulders and the jaw.
    const neck = 0.05 * smooth(6.1, 6.6, y) * (1 - smooth(7.2, 7.7, y)) * (1 - smooth(0.75, 1.2, Math.abs(x)));
    x *= 1 + neck;
    z = 0.55 + (z - 0.55) * (1 + neck * 0.5);
    if (isSkin(i) && y > 6.7) {
      const from = [Math.abs(x), y, z];
      let sideways = Math.abs(x);
      for (const { at, size, by } of FACE) {
        const much = bump(...from, at, size);
        sideways += by[0] * much * smooth(0, 0.08, from[0]);
        y += by[1] * much;
        z += by[2] * much;
      }
      // Narrower, more focused eyes.
      const eye = bump(...from, [0.29, 8.22, 1.42], [0.2, 0.085, 0.2]);
      y += (8.215 - from[1]) * 0.2 * eye;
      x = side * sideways;

      const line = hairline(from[0], from[2]);
      const height0 = from[1] + 0.03 * (wave(x * 21 + z * 13) - 0.5);
      hair[i] = smooth(line - 0.07, line - 0.01, height0);
      const much = smooth(line - 0.02, line + 0.07, height0);
      if (much > 0) {
        const top = smooth(8.5, 9.02, from[1]);
        const front = smooth(0.55, 1.35, from[2]);
        // Strands run back from the forehead and lean to one side.
        const across = x + 0.32 * z + 0.05 * Math.sin(z * 5 + x * 3);
        const lock = Math.abs(wave(across * 7.5 + 40) - 0.5) * 2;
        const strand = wave(across * 24 + 9) - 0.5;
        const fade = 0.004 + 0.035 * smooth(8.2, 8.75, from[1]);
        const height = much * (fade + top * (0.1 + 0.13 * front + 0.075 * (lock - 0.4) + 0.035 * strand));
        const [nx, ny, nz] = [normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2]];
        const lift = top * 0.6;
        x += height * (nx * (1 - lift) + lift * 0.22);
        y += height * (ny * (1 - lift) + lift * 0.95);
        z += height * (nz * (1 - lift) + lift * (0.05 + 0.4 * front));
      }
    }
    position.set(placeHead([x, y, z]), i * 3);
  }
  return hair;
}
