// Turns the full anatomy model (83 MB, git-ignored) into one small enough for a phone.
// Usage: node scripts/figure-model.mjs <folder with ec.bin and m.json> [triangles] [folder to write] [triangles on phones]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";
import { placeHead, shapeHead } from "./figure-head.mjs";

const [from, wanted = "90000", to = "public/figures/model", phoneTriangles = "16000"] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const model = JSON.parse(readFileSync(`${from}/m.json`, "utf8"));
const file = readFileSync(`${from}/ec.bin`);
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const [bodyCount, faces] = new Uint32Array(buffer, 0, 2);
let at = 8;
const eyes = model.eyes;
const count = bodyCount + eyes.v.length;
/** Reads one list and leaves room at the end for the eyes. */
const take = (Kind, size) => { const part = new Kind(count * size); part.set(new Kind(buffer, at, bodyCount * size)); at += bodyCount * size * Kind.BYTES_PER_ELEMENT; return part; };
const position = take(Float32Array, 3);
const normal = take(Float32Array, 3);
const info = take(Float32Array, 8);
const weight = take(Float32Array, 8);
const index = new Uint32Array(buffer, at, faces * 3);
at += index.byteLength;
const joint = take(Uint8Array, 8);

// The source calls these "other". Split them by the bones that move them.
const keys = [...model.keys, "forearms", "adductors", "eyes"];
const id = (name) => keys.indexOf(name);
const share = (vertex, pattern) => { let sum = 0; for (let j = 0; j < 8; j++) if (pattern.test(model.bones[joint[vertex * 8 + j]].n)) sum += weight[vertex * 8 + j]; return sum; };
const key = new Uint8Array(count);
for (let i = 0; i < bodyCount; i++) {
  key[i] = info[i * 8];
  if (key[i] !== id("other")) continue;
  const [lower, upper] = [share(i, /^lowerarm/), share(i, /^upperarm/)];
  const [x, y] = [Math.abs(position[i * 3]), position[i * 3 + 1]];
  if (lower > 0.5 || (lower > 0.3 && upper + lower > 0.9)) key[i] = id("forearms");
  else if (share(i, /^upperleg/) > 0.35 && x < 1.15 && y > -5 && y < Math.min(1.4, 0.2 + 1.05 * x)) key[i] = id("adductors");
}

const hair = shapeHead(position, normal, (i) => key[i] === id("skin"), bodyCount);
eyes.v.forEach((point, i) => { const v = bodyCount + i; position.set(placeHead(point), v * 3); key[v] = id("eyes"); weight[v * 8] = 1; joint[v * 8] = eyes.w[i][0][0]; });
const eyeIndex = Uint32Array.from(eyes.f, (v) => v + bodyCount);

// The head changed shape, so its surface directions are worked out again.
{
  const near = (v) => position[v * 3 + 1] > 6 && Math.abs(position[v * 3]) < 1.4;
  const sums = new Map();
  const name = (v) => `${position[v * 3].toFixed(4)},${position[v * 3 + 1].toFixed(4)},${position[v * 3 + 2].toFixed(4)}`;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const used = new Set();
  for (const list of [index, eyeIndex]) for (let t = 0; t < list.length; t += 3) {
    if (!near(list[t]) || !near(list[t + 1]) || !near(list[t + 2])) continue;
    a.fromArray(position, list[t] * 3); b.fromArray(position, list[t + 1] * 3).sub(a); c.fromArray(position, list[t + 2] * 3).sub(a);
    b.cross(c);
    for (let k = 0; k < 3; k++) { const v = list[t + k]; used.add(v); const at = name(v); const sum = sums.get(at); if (sum) sum.add(b); else sums.set(at, b.clone()); }
  }
  for (const v of used) { const sum = sums.get(name(v)); if ((key[v] === id("skin") || key[v] === id("eyes")) && sum.lengthSq() > 0) a.copy(sum).normalize().toArray(normal, v * 3); }
}

const clamp = (t) => Math.min(1, Math.max(0, t));
const smooth = (a, b, t) => { const s = clamp((t - a) / (b - a)); return s * s * (3 - 2 * s); };
const skin = new Uint8Array(count).map((_, i) => (key[i] === id("skin") || key[i] === id("eyes") ? 1 : 0));

// Every edge once, for passing values between neighbours.
const edges = (() => {
  const list = new Float64Array(index.length);
  for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const [a, b] = [index[t + k], index[t + ((k + 1) % 3)]]; list[t + k] = Math.min(a, b) * 2 ** 21 + Math.max(a, b); }
  list.sort();
  const out = [];
  for (let i = 0; i < list.length; i++) if (!i || list[i] !== list[i - 1]) out.push(Math.floor(list[i] / 2 ** 21), list[i] % 2 ** 21);
  return Uint32Array.from(out);
})();
/** Averages every point with its neighbours. `size` values belong to each point. */
function soften(values, size, passes, much = 1, where = null) {
  const near = new Float32Array(count).fill(1);
  for (const v of edges) near[v]++;
  for (let pass = 0; pass < passes; pass++) {
    const sum = values.slice();
    for (let e = 0; e < edges.length; e += 2) { const [a, b] = [edges[e] * size, edges[e + 1] * size]; for (let k = 0; k < size; k++) { sum[a + k] += values[b + k]; sum[b + k] += values[a + k]; } }
    for (let v = 0; v < count; v++) { const share = much * (where ? where[v] : 1); if (share) for (let k = 0; k < size; k++) values[v * size + k] += (sum[v * size + k] / near[v] - values[v * size + k]) * share; }
  }
  return values;
}
/** Surface directions, worked out again after the shape changes. Points in the same place share one. */
function direct(which) {
  const sums = new Map();
  const name = (v) => Math.round(position[v * 3] * 1e4) * 4e10 + Math.round(position[v * 3 + 1] * 1e4) * 2e5 + Math.round(position[v * 3 + 2] * 1e4);
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let t = 0; t < index.length; t += 3) {
    a.fromArray(position, index[t] * 3); b.fromArray(position, index[t + 1] * 3).sub(a); c.fromArray(position, index[t + 2] * 3).sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const at = name(index[t + k]); const sum = sums.get(at); if (sum) sum.add(b); else sums.set(at, b.clone()); }
  }
  for (let v = 0; v < bodyCount; v++) { if (!which(v)) continue; const sum = sums.get(name(v)); if (sum && sum.lengthSq() > 0) a.copy(sum).normalize().toArray(normal, v * 3); }
}

/** The front of the knee is one soft shape, not a heap of small parts. */
const knee = (x, y, z) => { const off = Math.abs(x - (1.44 - 0.118 * (y + 3.05))); return y < -2.75 && y > -4.35 + 1.9 * off && z > 0.12; };
// The source leaves the ribs and the sides of the waist blank, and runs the thigh muscles past the knee.
for (let i = 0; i < bodyCount; i++) {
  const [x, y, z] = [Math.abs(position[i * 3]), position[i * 3 + 1], position[i * 3 + 2]];
  if (key[i] === id("obliques") && x < 0.78 - 0.1 * (y - 4) && y > 3.3 && z > 0) key[i] = id("abs");
  if ((key[i] === id("quads") && y < -2.98) || (key[i] === id("hams") && y < -2.9)) key[i] = id("tendon");
  if (knee(x, y, z) && ["bone", "tendon", "other"].includes(keys[key[i]])) key[i] = id("tendon");
}
/** The finger-like slips where the ribs meet the side of the waist: which slip a point is on, or 0. Each has a round tip. */
const slip = (x, y, z) => {
  const round = Math.atan2(x, z + 0.1);
  const down = y + 0.55 * (round - 0.9);
  const step = ((((down - 2.55) / 0.5) % 1) + 1) % 1;
  const front = 0.86 + 0.16 * smooth(4.9, 2.9, y) + 0.3 * (1 - Math.sqrt(1 - (2 * step - 1) ** 2));
  return y > 2.75 && round > front ? 1 + Math.floor((down - 2.55) / 0.5 + 20) : 0;
};

/** The forearm has a dozen strands thinner than a drawn line. Five bundles around its bone read better. */
const bundle = (() => {
  const at = (name) => new Vector3(...model.bones.find((one) => one.n === name).h);
  const [elbow, axis, p] = [at("lowerarm01.L"), at("wrist.L").sub(at("lowerarm01.L")), new Vector3()];
  const across = new Vector3(0, 0, 1).addScaledVector(axis, -axis.z / axis.lengthSq()).normalize();
  const up = new Vector3().crossVectors(axis, across).normalize();
  const left = Math.sign(elbow.x);
  return (x, y, z) => { p.set(Math.abs(x) * left, y, z).sub(elbow); return Math.floor(((Math.atan2(p.dot(up), p.dot(across)) / (2 * Math.PI) + 1 + 0.12 * (p.dot(axis) / axis.lengthSq())) % 1) * 5); };
})();
/** The bands across the abs lie on the folds of the source, which show through anywhere else. */
const band = (x, y) => 1 + (y + 0.35 * x < 4.12 ? 1 : 0) + [3.42, 2.78, 2.12].filter((cut) => y + 0.1 * x < cut).length;

// 1. Find each separate muscle: neighbours with the same name and unbroken fibres. The abs are cut into their own blocks.
const cell = new Uint8Array(count);
for (let i = 0; i < bodyCount; i++) {
  const [x, y] = [position[i * 3], position[i * 3 + 1]];
  const row = key[i] === id("obliques") ? slip(Math.abs(x), y, position[i * 3 + 2]) : key[i] === id("abs") ? band(Math.abs(x), y) : 0;
  if (key[i] === id("tendon") && knee(Math.abs(x), y, position[i * 3 + 2])) { cell[i] = 60 + (x > 0 ? 0 : 1); continue; }
  if (key[i] === id("forearms")) { cell[i] = 70 + bundle(x, y, position[i * 3 + 2]) * 2 + (x > 0 ? 0 : 1); continue; }
  const middle = skin[i] || (Math.abs(x) < 0.3 && y < 0.15);
  cell[i] = row * 2 + (middle || x > 0 ? 0 : 1);
}
const root = new Uint32Array(count).map((_, i) => i);
let settled = null;
const find = (v) => { if (settled) return settled[v]; while (root[v] !== v) v = root[v] = root[root[v]]; return v; };
const jump = (a, b) => Math.hypot(info[a * 8 + 4] - info[b * 8 + 4], info[a * 8 + 5] - info[b * 8 + 5], info[a * 8 + 6] - info[b * 8 + 6]);
for (let e = 0; e < edges.length; e += 2) { const [a, b] = [edges[e], edges[e + 1]]; if (key[a] === key[b] && cell[a] === cell[b] && (skin[a] || cell[a] >= 60 || key[a] === id("abs") || jump(a, b) < 6)) root[find(a)] = find(b); }
// The strap muscle that crosses the thigh is not an inner thigh muscle.
{
  const [low, high] = [new Float32Array(count).fill(9), new Float32Array(count).fill(-9)];
  for (let v = 0; v < bodyCount; v++) { const at = find(v); const y = position[v * 3 + 1]; low[at] = Math.min(low[at], y); high[at] = Math.max(high[at], y); }
  for (let v = 0; v < bodyCount; v++) if (key[v] === id("adductors") && low[find(v)] < -3.45 && high[find(v)] > 0.7) key[v] = id("other");
}
const sizes = new Uint32Array(count);
for (let v = 0; v < bodyCount; v++) sizes[find(v)]++;
// Crumbs join the muscle around them.
for (let pass = 0; pass < 30; pass++) for (let e = 0; e < edges.length; e += 2) {
  const [a, b] = [find(edges[e]), find(edges[e + 1])];
  if (a === b || key[a] !== key[b]) continue;
  if (sizes[a] < 260 || sizes[b] < 260) { const [from, to] = sizes[a] < sizes[b] ? [a, b] : [b, a]; root[from] = to; sizes[to] += sizes[from]; }
}

const highest = new Map();
for (let v = 0; v < bodyCount; v++) highest.set(find(v), Math.max(highest.get(find(v)) ?? -9, position[v * 3 + 1]));

// 2. How far each point is from the edge of its muscle.
const REACH_IN = 0.6;
const inside = new Float32Array(count).fill(REACH_IN);
const lengths = new Float32Array(edges.length / 2);
const borders = new Map();
for (let e = 0; e < edges.length; e += 2) {
  const [a, b] = [edges[e], edges[e + 1]];
  lengths[e / 2] = Math.hypot(position[a * 3] - position[b * 3], position[a * 3 + 1] - position[b * 3 + 1], position[a * 3 + 2] - position[b * 3 + 2]);
  const [p, q] = [find(a), find(b)];
  if (p === q) continue;
  inside[a] = Math.min(inside[a], lengths[e / 2] / 2); inside[b] = Math.min(inside[b], lengths[e / 2] / 2);
  const pair = Math.min(p, q) + "," + Math.max(p, q);
  borders.set(pair, (borders.get(pair) ?? 0) + lengths[e / 2]);
}
for (let pass = 0; pass < 40; pass++) for (let e = 0; e < edges.length; e += 2) { const [a, b, far] = [edges[e], edges[e + 1], lengths[e / 2]]; if (inside[a] > inside[b] + far) inside[a] = inside[b] + far; else if (inside[b] > inside[a] + far) inside[b] = inside[a] + far; }

// 3. Give neighbours different signs in at least one of two channels. A line drawn where a sign flips stays razor sharp however few triangles there are.
const tints = new Map();
{
  const near = new Map();
  for (const [pair, length] of borders) { const [p, q] = pair.split(",").map(Number); for (const [a, b] of [[p, q], [q, p]]) { if (!near.has(a)) near.set(a, []); near.get(a).push([b, length]); } }
  const clash = (v, tint) => near.get(v).reduce((sum, [other, length]) => sum + (tints.get(other) === tint ? length : 0), 0);
  const order = [...near.keys()].sort((a, b) => near.get(b).length - near.get(a).length);
  let left = 0;
  for (let pass = 0; pass < 60; pass++) { left = 0; for (const v of order) { const costs = [0, 1, 2, 3].map((tint) => clash(v, tint) + 1e-6 * ((v * 7 + tint * 13 + pass * 5) % 11)); tints.set(v, costs.indexOf(Math.min(...costs))); left += Math.min(...costs); } }
  console.log(`${near.size} muscles, ${(left / 2).toFixed(2)} dm of borders left without a sharp line`);
}
const signs = new Float32Array(count * 2);
for (let v = 0; v < bodyCount; v++) { const tint = tints.get(find(v)) ?? 0; signs[v * 2] = inside[v] * (tint & 1 ? -1 : 1); signs[v * 2 + 1] = inside[v] * (tint & 2 ? -1 : 1); }
for (let v = bodyCount; v < count; v++) signs[v * 2] = signs[v * 2 + 1] = REACH_IN;
soften(signs, 2, 9);
// The borders are smoother now, so points that ended up across one change sides.
settled = Uint32Array.from({ length: count }, (_, v) => find(v));
for (let pass = 0; pass < 8; pass++) for (let e = 0; e < edges.length; e += 2) for (const [a, b] of [[edges[e], edges[e + 1]], [edges[e + 1], edges[e]]]) {
  if (settled[a] === settled[b] || skin[a] || skin[b]) continue;
  const tint = (signs[a * 2] < 0 ? 1 : 0) + (signs[a * 2 + 1] < 0 ? 2 : 0);
  if (tint !== tints.get(settled[a]) && tint === tints.get(settled[b])) { settled[a] = settled[b]; key[a] = key[b]; }
}
const belly = new Float32Array(count).map((_, v) => Math.min(Math.abs(signs[v * 2]), Math.abs(signs[v * 2 + 1])));
soften(belly, 1, 3);

// The four heads of the thigh, and the three of the shoulder, are one mass with lines on it. So their fullness is measured from the edge of the group.
const MASS = [["quads"], ["fdelt", "sdelt", "rdelt"]].map((names) => new Set(names.map(id)));
const mass = new Int8Array(count).map((_, v) => (v < bodyCount ? MASS.findIndex((group) => group.has(key[v])) : -1));
/** The abs come with their own bumps in other places. They are softened, and each block then swells by itself. */
const sheet = new Uint8Array(count).map((_, v) => (v < bodyCount && key[v] === id("abs") ? 1 : 0));
/** The pale strap down the outside of the thigh. */
const strap = new Uint8Array(count).map((_, v) => (v < bodyCount && ["other", "tendon"].includes(keys[key[v]]) && Math.abs(position[v * 3]) > 1.1 && position[v * 3 + 1] > -2.9 && position[v * 3 + 1] < 1.6 && share(v, /^upperleg/) > 0.4 ? 1 : 0));
const whole = new Float32Array(count).fill(REACH_IN);
for (let e = 0; e < edges.length; e += 2) { const [a, b] = [edges[e], edges[e + 1]]; if (mass[a] !== mass[b] || strap[a] !== strap[b] || sheet[a] !== sheet[b]) whole[a] = whole[b] = 0; }
for (let pass = 0; pass < 60; pass++) for (let e = 0; e < edges.length; e += 2) { const [a, b, far] = [edges[e], edges[e + 1], lengths[e / 2]]; if (whole[a] > whole[b] + far) whole[a] = whole[b] + far; else if (whole[b] > whole[a] + far) whole[b] = whole[a] + far; }

// 4. An athletic build. Limbs get thicker around their bones, and the waist narrower. Joints stay put, so poses still fit.
const bone = (name) => new Vector3(...model.bones.find((one) => one.n === name).h);
/** From joint, to joint, bones that carry it, and how much thicker it is along the way. */
const LIMBS = ["L", "R"].flatMap((side) => [
  [bone(`upperarm01.${side}`), bone(`lowerarm01.${side}`), new RegExp(`^upperarm.*${side}$`), [[0, 0.06], [0.3, 0.16], [0.65, 0.2], [1, 0.08]]],
  [bone(`lowerarm01.${side}`), bone(`wrist.${side}`), new RegExp(`^lowerarm.*${side}$`), [[0, 0.08], [0.3, 0.3], [0.65, 0.16], [1, 0.02]]],
  [bone(`upperleg01.${side}`), bone(`lowerleg01.${side}`), new RegExp(`^upperleg.*${side}$`), [[0, 0.02], [0.35, 0.12], [0.75, 0.14], [1, 0.02]]],
  [bone(`lowerleg01.${side}`), bone(`foot.${side}`), new RegExp(`^lowerleg.*${side}$`), [[0, 0.02], [0.3, 0.27], [0.62, 0.12], [1, 0]]],
]);
const along = (list, t) => { const i = Math.max(1, list.findIndex(([at]) => at >= t)); const [[a, x], [b, y]] = [list[i - 1], list[i]]; return x + (y - x) * smooth(a, b, t); };
/** Extra fullness in the middle of the big muscles. */
const FULL = { chest: 0.17, fdelt: 0.07, sdelt: 0.1, rdelt: 0.07, biceps: 0.08, triceps: 0.08, lats: 0.08, traps: 0.05, glutes: 0.06, quads: 0.09, hams: 0.05, calves: 0.07, abs: 0.13, obliques: 0.05, forearms: 0.03 };
// First flatten the small ropes, so the body reads as a few large forms with lines between them.
const firm = new Float32Array(count).map((_, v) => (v >= bodyCount || skin[v] ? 0 : keys[key[v]] === "abs" ? 0.8 : 0.55));
soften(firm, 1, 6);
for (let v = 0; v < count; v++) if (v >= bodyCount || (skin[v] && position[v * 3 + 1] > 6)) firm[v] = 0;
soften(position, 3, 7, 1, firm);
soften(position, 3, 110, 1, new Float32Array(count).map((_, v) => (sheet[v] ? 0.9 : mass[v] < 0 && !strap[v] ? 0 : [0.95, 0.5][mass[v]] ?? 0.9) * smooth(0.02, 0.2, whole[v])));
soften(position, 3, 26, 1, new Float32Array(count).map((_, v) => (v < bodyCount && key[v] === id("forearms") ? 0.85 : 0)));
const full = new Float32Array(count);
for (let v = 0; v < bodyCount; v++) full[v] = (FULL[keys[key[v]]] ?? 0) * smooth(0, 0.5, mass[v] < 0 ? belly[v] : whole[v]);
soften(full, 1, 10);
{
  const [p, base, axis, off] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  for (let v = 0; v < bodyCount; v++) {
    if (skin[v] && position[v * 3 + 1] > 6) continue;
    p.fromArray(position, v * 3);
    const [x, y, z] = p.toArray();
    p.addScaledVector(off.fromArray(normal, v * 3), full[v]);
    for (const [a, b, pattern, profile] of LIMBS) {
      const much = share(v, pattern);
      if (much < 0.02) continue;
      axis.subVectors(b, a);
      const t = clamp(base.subVectors(p, a).dot(axis) / axis.lengthSq());
      off.copy(base).addScaledVector(axis, -base.dot(axis) / axis.lengthSq());
      p.addScaledVector(off, along(profile, t) * much);
    }
    const trunk = 1 - share(v, /^(upperarm|lowerarm|wrist|meta|finger|upperleg|lowerleg|foot|toe)/);
    const waist = 0.06 * smooth(0.9, 2, y) * smooth(3.7, 2.4, y);
    p.x -= x * waist * trunk;
    p.z -= (z - 0.1) * waist * 0.4 * trunk;
    p.toArray(position, v * 3);
  }
}

// The kneecap sits in the tendon instead of on top of it, and a fine groove runs between muscles.
{
  const front = new Float32Array(count).map((_, v) => { const [y, z] = [position[v * 3 + 1], position[v * 3 + 2]]; return v < bodyCount && z > 0.3 ? 0.9 * smooth(-4.1, -3.7, y) * smooth(-2.5, -2.8, y) : 0; });
  soften(position, 3, 34, 1, front);
  direct((v) => !(skin[v] && position[v * 3 + 1] > 6));
  for (let v = 0; v < bodyCount; v++) if (!skin[v]) for (let k = 0; k < 3; k++) position[v * 3 + k] -= normal[v * 3 + k] * 0.012 * Math.exp(-((belly[v] / 0.045) ** 2)) * (1 - front[v]) * (mass[v] < 0 ? 1 : 0.35);
}

// 5. Smooth the hips a little and keep them plain.
const cloth = new Float32Array(count).map((_, v) => { const y = position[v * 3 + 1]; return v < bodyCount && Math.abs(position[v * 3]) < 2.6 ? 0.5 * smooth(-1.15, -0.9, y) * smooth(2, 1.75, y) : 0; });
soften(position, 3, 9, 1, cloth);
const seat = new Float32Array(count).map((_, v) => { const [x, y] = [Math.abs(position[v * 3]), position[v * 3 + 1]]; return v < bodyCount ? smooth(0.6, 0.3, x) * smooth(-0.9, -0.6, y) * smooth(0.95, 0.6, y) : 0; });
soften(position, 3, 60, 1, seat);
direct((v) => !(skin[v] && position[v * 3 + 1] > 6));

// 6. Fine creases: knuckles, toes, tendons. How far each point lies below its surroundings.
const crease = new Float32Array(count);
{
  const even = soften(position.slice(), 3, 14);
  for (let v = 0; v < bodyCount; v++) { if (skin[v] && position[v * 3 + 1] > 6) continue; let below = 0; for (let k = 0; k < 3; k++) below += (even[v * 3 + k] - position[v * 3 + k]) * normal[v * 3 + k]; crease[v] = clamp(below / 0.02); }
  soften(crease, 1, 1);
}

// Fibres of the long muscles follow the muscle's own shape: they spread over its belly and draw together at both ends.
{
  const own = new Set(["quads", "chest", "traps", "glutes", "skin", "abs", "lats", "obliques", "eyes"].map(id));
  const groups = new Map();
  for (let v = 0; v < bodyCount; v++) if (!own.has(key[v])) { const at = find(v); if (!groups.has(at)) groups.set(at, []); groups.get(at).push(v); }
  let tag = 0;
  for (const list of groups.values()) {
    tag = (tag + 17.3) % 90;
    const [c, n, p, axis, next] = [new Vector3(), new Vector3(), new Vector3(), new Vector3(0.1, 1, 0.1), new Vector3()];
    for (const v of list) { c.add(p.fromArray(position, v * 3)); n.add(p.fromArray(normal, v * 3)); }
    c.divideScalar(list.length);
    // The longest direction of the muscle.
    for (let turn = 0; turn < 24; turn++) { next.set(0, 0, 0); for (let i = 0; i < list.length; i += Math.ceil(list.length / 1500)) { p.fromArray(position, list[i] * 3).sub(c); next.addScaledVector(p, p.dot(axis)); } axis.copy(next).normalize(); }
    n.addScaledVector(axis, -n.dot(axis)).normalize();
    const side = new Vector3().crossVectors(axis, n);
    const at = list.map((v) => { p.fromArray(position, v * 3).sub(c); return [p.dot(axis), p.dot(side), p.dot(n)]; });
    const [low, high] = [Math.min(...at.map(([a]) => a)), Math.max(...at.map(([a]) => a))];
    const spread = Math.max(0.05, Math.sqrt(at.reduce((sum, [, w]) => sum + w * w, 0) / at.length) * 1.7);
    const BINS = 14;
    const bins = Array.from({ length: BINS }, () => [9, -9]);
    const bin = (a) => ((a - low) / (high - low + 1e-6)) * (BINS - 1);
    const around = at.map(([, w, h]) => Math.atan2(w, h + spread * 1.1) * spread);
    at.forEach(([a], i) => { const b = bins[Math.round(bin(a))]; b[0] = Math.min(b[0], around[i]); b[1] = Math.max(b[1], around[i]); });
    const mid = bins.map((b) => (b[0] > b[1] ? [0, spread] : [(b[0] + b[1]) / 2, Math.max(0.03, (b[1] - b[0]) / 2)]));
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < BINS; i++) mid[i] = [0, 1].map((k) => (mid[Math.max(0, i - 1)][k] + mid[i][k] * 2 + mid[Math.min(BINS - 1, i + 1)][k]) / 4);
    list.forEach((v, i) => {
      const b = bin(at[i][0]);
      const [i0, f] = [Math.min(BINS - 2, Math.floor(b)), b - Math.min(BINS - 2, Math.floor(b))];
      const [m, w] = [0, 1].map((k) => mid[i0][k] * (1 - f) + mid[i0 + 1][k] * f);
      const even = Math.min(1.9, spread / w);
      info.set([((around[i] - m) * even) / 0.036, at[i][0] * 1.1, tag], v * 8 + 4);
    });
  }
  for (let v = 0; v < bodyCount; v++) {
    const [x, y, z] = [Math.abs(position[v * 3]), position[v * 3 + 1], position[v * 3 + 2]];
    if (key[v] === id("abs")) info.set([x / 0.046, y * 3, 11], v * 8 + 4);
    if (key[v] === id("obliques")) {
      const round = Math.atan2(x, z + 0.1);
      // The outer layer runs down and forward, the slips point the other way.
      const [w, tilt] = slip(x, y, z) ? [round * 1.35, 0.35] : [round * 1.35, -0.8];
      info.set([(y * Math.cos(tilt) + w * Math.sin(tilt)) / 0.036, (w * Math.cos(tilt) - y * Math.sin(tilt)) * 1.1, tilt > 0 ? 23 : 31], v * 8 + 4);
    }
    if (key[v] === id("lats")) {
      const [dx, dy] = [2.05 - Math.atan2(x, -z + 0.3) * 1.15, y - 5.6];
      info.set([(Math.atan2(dx, -dy) * 2.6) / 0.036, Math.hypot(dx, dy) * 1.1, 41], v * 8 + 4);
    }
  }
}

const about = new Map();
for (let v = 0; v < bodyCount; v++) if (key[v] === id("quads")) { const sum = about.get(find(v)) ?? [0, 0]; const y = position[v * 3 + 1]; const t = clamp((0.47 - y) / 3.52); sum[0] += Math.atan2(Math.abs(position[v * 3]) - (0.97 + 0.47 * t), position[v * 3 + 2] - 0.3); sum[1]++; about.set(find(v), sum); }
// The outer and inner thigh muscles run diagonally to the kneecap, and the one between them spreads from its middle line.
for (let v = 0; v < bodyCount; v++) {
  if (key[v] !== id("quads")) continue;
  const [x, y, z] = [Math.abs(position[v * 3]), position[v * 3 + 1], position[v * 3 + 2]];
  const t = clamp((0.47 - y) / 3.52);
  const round = Math.atan2(x - (0.97 + 0.47 * t), z - 0.3) * 0.75;
  const [high, outer] = [highest.get(find(v)), about.get(find(v))[0] / about.get(find(v))[1] > 0.25];
  const down = Math.max(0, -1 - y);
  const across = high > 1 ? (Math.abs(round - 0.12) - 0.3 * y) * 0.95 : outer ? (round + 0.24 * down + 0.1 * down * down) * 0.9 : (round - 0.27 * down - 0.3 * down * down) * 0.8;
  info[v * 8 + 4] = across / 0.036;
  info[v * 8 + 5] = y * 1.2;
  info[v * 8 + 6] = high > 1 ? 7 + 11 * Math.sign(round - 0.12) : 53;
}

// Shade reaches a set distance in from each edge. On narrow muscles that would darken all of it, so there the distance counts for more.
const widest = new Float32Array(count);
for (let v = 0; v < bodyCount; v++) widest[find(v)] = Math.max(widest[find(v)], belly[v]);
for (let v = 0; v < bodyCount; v++) { const much = key[v] === id("abs") ? 1.5 : Math.min(2.2, Math.max(1, 0.34 / Math.max(0.05, widest[find(v)]))); signs[v * 2] *= much; signs[v * 2 + 1] *= much; }

// Keep detail where the surface turns and where one muscle meets the next.
const guide = new Float32Array(count * 6);
for (let i = 0; i < count; i++) guide.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], signs[i * 2], signs[i * 2 + 1], crease[i]], i * 6);
// The face gets its own share of the triangles, because that is where people look. So do hands and feet, or their nails and knuckles go first.
const HEAD = 26400;
const HANDS = 9000;
const parts = [[], [], []];
for (let t = 0; t < index.length; t += 3) { const face = [index[t], index[t + 1], index[t + 2]]; parts[face.every((v) => key[v] === id("skin") && position[v * 3 + 1] > 6.6) ? 0 : face.every((v) => key[v] === id("skin")) ? 2 : 1].push(...face); }
let error = 0;
const reduced = parts.map((part, i) => {
  const [list, off] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(part), position, 3, guide, 6, [0.4, 0.4, 0.4, 1.2, 1.2, 0.15], null, Math.min(part.length, [HEAD, Number(wanted) - HEAD - HANDS, HANDS][i] * 3), 1, ["LockBorder"]);
  error = Math.max(error, off);
  return list;
});
const simple = Uint32Array.from([...reduced, eyeIndex].flatMap((list) => Array.from(list)));
const [remap, vertices] = MeshoptEncoder.reorderMesh(simple, true, true);
const source = new Uint32Array(vertices);
for (let i = 0; i < count; i++) if (remap[i] !== 0xffffffff) source[remap[i]] = i;
console.log(`${faces} to ${simple.length / 3} triangles, ${vertices} points, error ${error.toFixed(4)}`);

// Soft shade in folds and grooves, worked out once here so the phone doesn't have to.
const small = new BufferGeometry();
small.setAttribute("position", new BufferAttribute(Float32Array.from({ length: vertices * 3 }, (_, i) => position[source[Math.floor(i / 3)] * 3 + (i % 3)]), 3));
small.setIndex(new BufferAttribute(simple.slice(), 1));
// Shadows only need the outline, so they get their own much lighter version of the same points.
const [outline] = MeshoptSimplifier.simplify(simple, small.attributes.position.array, 3, 20000 * 3, 1);
const tree = new MeshBVH(small);
const RAYS = 48;
const REACH = 0.9;
const spots = Array.from({ length: RAYS }, (_, i) => { const z = Math.sqrt(1 - (i + 0.5) / RAYS); const r = Math.sqrt(1 - z * z); const turn = i * 2.399963; return [r * Math.cos(turn), r * Math.sin(turn), z]; });
const [n, side, up, ray] = [new Vector3(), new Vector3(), new Vector3(), new Ray()];
const shade = new Float32Array(vertices);
for (let v = 0; v < vertices; v++) {
  n.fromArray(normal, source[v] * 3).normalize();
  side.set(Math.abs(n.y) > 0.9 ? 1 : 0, Math.abs(n.y) > 0.9 ? 0 : 1, 0).cross(n).normalize();
  up.crossVectors(n, side);
  let blocked = 0;
  for (const [a, b, c] of spots) {
    ray.origin.fromArray(position, source[v] * 3).addScaledVector(n, 0.012);
    ray.direction.set(0, 0, 0).addScaledVector(side, a).addScaledVector(up, b).addScaledVector(n, c);
    const hit = tree.raycastFirst(ray, DoubleSide, 0, REACH);
    if (hit) blocked += 1 - hit.distance / REACH;
  }
  shade[v] = 1 - (blocked / RAYS) * (key[source[v]] === id("quads") ? 0.45 : 1);
}

// Even out the shade between neighbours, or single dark points show as speckles.
for (let pass = 0; pass < 3; pass++) {
  const [sum, near] = [shade.slice(), new Float32Array(vertices).fill(1)];
  for (let t = 0; t < simple.length; t += 3) for (let k = 0; k < 3; k++) { const [a, b] = [simple[t + k], simple[t + ((k + 1) % 3)]]; sum[a] += shade[b]; near[a]++; sum[b] += shade[a]; near[b]++; }
  for (let v = 0; v < vertices; v++) shade[v] = sum[v] / near[v];
}

// Muscle fibres jump where two muscles meet. Those points get no fibre lines, or they would smear.
const seam = new Uint8Array(vertices);
for (let t = 0; t < simple.length; t += 3) {
  const corner = [0, 1, 2].map((k) => simple[t + k]);
  for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
    const [p, q] = [source[corner[a]], source[corner[b]]];
    if (find(p) !== find(q) || jump(p, q) > 16) seam[corner[a]] = seam[corner[b]] = 1;
  }
}

/** Every value for a point packed into 32 bytes: position 6, muscle 1, seam 1, fibre 6, muscle edges 2, normal 3, hair 1, looks 4, joints 4, weights 4. */
const STRIDE = 32;
const packed = new Uint8Array(vertices * STRIDE);
const view = new DataView(packed.buffer);
const POSITION = 10 / 32767;
const FIBRE = 0.025;
const EDGE = 0.4;
for (let v = 0; v < vertices; v++) {
  const s = source[v];
  const o = v * STRIDE;
  for (let k = 0; k < 3; k++) {
    view.setInt16(o + k * 2, Math.round(position[s * 3 + k] / POSITION), true);
    view.setInt16(o + 8 + k * 2, Math.max(-32767, Math.min(32767, Math.round(info[s * 8 + 4 + k] / FIBRE))), true);
    view.setInt8(o + 16 + k, Math.round(normal[s * 3 + k] * 127));
  }
  for (let k = 0; k < 2; k++) view.setInt8(o + 14 + k, Math.round(Math.max(-1, Math.min(1, signs[s * 2 + k] / EDGE)) * 127));
  view.setUint8(o + 6, key[s]);
  view.setUint8(o + 7, seam[v]);
  view.setUint8(o + 19, Math.round(hair[s] * 255) || 0);
  [key[s] === id("skin") || key[s] === id("eyes") ? 1 : 0, Math.max(info[s * 8 + 1], key[s] === id("tendon") || key[s] === id("bone") ? 1 : 0), crease[s], shade[v]].forEach((value, k) => view.setUint8(o + 20 + k, Math.round(Math.min(1, Math.max(0, value)) * 255)));
  const best = [0, 1, 2, 3, 4, 5, 6, 7].map((j) => [weight[s * 8 + j], joint[s * 8 + j]]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const total = best.reduce((sum, [w]) => sum + w, 0);
  const rounded = best.map(([w]) => Math.round((w / total) * 255));
  rounded[0] += 255 - rounded.reduce((sum, w) => sum + w, 0);
  best.forEach(([, j], k) => { view.setUint8(o + 24 + k, j); view.setUint8(o + 28 + k, rounded[k]); });
}
let [least, most] = [9, -9];
for (let i = 0; i < count * 3; i++) { least = Math.min(least, position[i]); most = Math.max(most, position[i]); }
if (most > 10 || least < -10) throw new Error(`The model is bigger than the packing allows: ${least} to ${most}`);

// Phones show the figure a third as large, so a lighter set of triangles over the same points looks the same there and draws far faster.
// The head is cut on its own, or the body's larger muscles would take the detail the face needs. `compact` in lean.ts splits it the same way.
const HEAD_PHONE = 5500;
// So are the hands, or fingers have too few points to close round a bar. Sharing with the body left them about 450.
const HANDS_PHONE = 2400;
const onHand = (v) => share(source[v], /^(wrist|metacarpal|finger)/) > 0.5;
const looks = new Float32Array(vertices * 7);
for (let v = 0; v < vertices; v++) looks.set([...guide.subarray(source[v] * 6, source[v] * 6 + 6), hair[source[v]]], v * 7);
const onHead = (v) => position[source[v] * 3 + 1] > 6.5 && (key[source[v]] === id("skin") || key[source[v]] === id("eyes"));
const split = [[], [], []];
for (let t = 0; t < simple.length; t += 3) { const corners = [...simple.subarray(t, t + 3)]; split[corners.every(onHead) ? 1 : corners.every(onHand) ? 2 : 0].push(...corners); }
const phone = Uint32Array.from(split.flatMap((part, i) => [...MeshoptSimplifier.simplifyWithAttributes(Uint32Array.from(part), small.attributes.position.array, 3, looks, 7, [0.4, 0.4, 0.4, 1.2, 1.2, 0.15, 0.5], null, [Number(phoneTriangles) - HEAD_PHONE - 450, HEAD_PHONE, HANDS_PHONE][i] * 3, 1, ["LockBorder"])[0]]));
// Draw neighbours after each other, so fewer points are worked out twice. This renumbers the points, so number them back.
const [moved] = MeshoptEncoder.reorderMesh(phone, true, false);
const back = new Map([...moved].flatMap((to, v) => (to === 0xffffffff ? [] : [[to, v]])));
phone.forEach((to, i) => { phone[i] = back.get(to); });
console.log(`${phone.length / 3} triangles on phones`);
const encode = (list) => MeshoptEncoder.encodeIndexBuffer(new Uint8Array(list.buffer, list.byteOffset, list.length * 4), list.length, 4);
const [points, order, shadow, phoneOrder] = [MeshoptEncoder.encodeVertexBuffer(packed, vertices, STRIDE), encode(simple), encode(outline), encode(phone)];
mkdirSync(to, { recursive: true });
writeFileSync(`${to}/body.bin`, Buffer.concat([points, order, shadow, phoneOrder]));
const short = (list) => list.map((value) => Number(value.toFixed(4)));
writeFileSync(`${to}/body.json`, JSON.stringify({ vertices, indices: simple.length, points: points.length, order: order.length, outline: outline.length, shadow: shadow.length, phone: phone.length, position: POSITION, fibre: FIBRE, edge: EDGE, keys, bones: model.bones.map(({ n: name, p, h, t }) => ({ name, parent: p, head: short(h), tail: short(t) })) }));
console.log(`${((points.length + order.length + shadow.length + phoneOrder.length) / 1e6).toFixed(2)} MB`);
