// Turns the full anatomy model (83 MB, git-ignored) into one small enough for a phone.
// Usage: node scripts/figure-model.mjs <folder with ec.bin and m.json> [triangles]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import { BufferAttribute, BufferGeometry, DoubleSide, Ray, Vector3 } from "three";
import { MeshBVH } from "three-mesh-bvh";

const [from, wanted = "110000"] = process.argv.slice(2);
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const model = JSON.parse(readFileSync(`${from}/m.json`, "utf8"));
const file = readFileSync(`${from}/ec.bin`);
const buffer = file.buffer.slice(file.byteOffset, file.byteOffset + file.length);
const [count, faces] = new Uint32Array(buffer, 0, 2);
let at = 8;
const take = (Kind, size) => { const part = new Kind(buffer, at, size); at += part.byteLength; return part; };
const position = take(Float32Array, count * 3);
const normal = take(Float32Array, count * 3);
const info = take(Float32Array, count * 8);
const weight = take(Float32Array, count * 8);
const index = take(Uint32Array, faces * 3);
const joint = take(Uint8Array, count * 8);

// The source calls these "other". Split them by the bones that move them.
const keys = [...model.keys, "forearms", "adductors"];
const id = (name) => keys.indexOf(name);
const share = (vertex, pattern) => { let sum = 0; for (let j = 0; j < 8; j++) if (pattern.test(model.bones[joint[vertex * 8 + j]].n)) sum += weight[vertex * 8 + j]; return sum; };
const key = new Uint8Array(count);
for (let i = 0; i < count; i++) {
  key[i] = info[i * 8];
  if (key[i] !== id("other")) continue;
  const [lower, upper] = [share(i, /^lowerarm/), share(i, /^upperarm/)];
  const [x, y] = [Math.abs(position[i * 3]), position[i * 3 + 1]];
  if (lower > 0.5 || (lower > 0.3 && upper + lower > 0.9)) key[i] = id("forearms");
  else if (share(i, /^upperleg/) > 0.35 && x < 1.15 && y > -5 && y < 0.9) key[i] = id("adductors");
}

// Keep detail where the surface turns, in the grooves, and where one muscle meets the next.
const guide = new Float32Array(count * 6);
for (let i = 0; i < count; i++) guide.set([normal[i * 3], normal[i * 3 + 1], normal[i * 3 + 2], info[i * 8 + 3], info[i * 8 + 1], key[i] / 4], i * 6);
const [simple, error] = MeshoptSimplifier.simplifyWithAttributes(new Uint32Array(index), position, 3, guide, 6, [0.35, 0.35, 0.35, 0.5, 0.4, 0.5], null, Number(wanted) * 3, 1);
const [remap, vertices] = MeshoptEncoder.reorderMesh(simple, true, true);
const source = new Uint32Array(vertices);
for (let i = 0; i < count; i++) if (remap[i] !== 0xffffffff) source[remap[i]] = i;
console.log(`${faces} to ${simple.length / 3} triangles, ${vertices} points, error ${error.toFixed(4)}`);

// Soft shade in folds and grooves, worked out once here so the phone doesn't have to.
const small = new BufferGeometry();
small.setAttribute("position", new BufferAttribute(Float32Array.from({ length: vertices * 3 }, (_, i) => position[source[Math.floor(i / 3)] * 3 + (i % 3)]), 3));
small.setIndex(new BufferAttribute(simple.slice(), 1));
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
  shade[v] = 1 - blocked / RAYS;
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
    if (key[p] !== key[q] || Math.hypot(...[4, 5, 6].map((k) => info[p * 8 + k] - info[q * 8 + k])) > 6) seam[corner[a]] = seam[corner[b]] = 1;
  }
}

/** Every value for a point packed into 32 bytes: position 6, spare 2, fibre 6, spare 2, normal 4, looks 4, joints 4, weights 4. */
const STRIDE = 32;
const packed = new Uint8Array(vertices * STRIDE);
const view = new DataView(packed.buffer);
const POSITION = 9.5 / 32767;
const FIBRE = 0.025;
for (let v = 0; v < vertices; v++) {
  const s = source[v];
  const o = v * STRIDE;
  for (let k = 0; k < 3; k++) {
    view.setInt16(o + k * 2, Math.round(position[s * 3 + k] / POSITION), true);
    view.setInt16(o + 8 + k * 2, Math.max(-32767, Math.min(32767, Math.round(info[s * 8 + 4 + k] / FIBRE))), true);
    view.setInt8(o + 16 + k, Math.round(normal[s * 3 + k] * 127));
  }
  view.setUint8(o + 6, key[s]);
  view.setUint8(o + 7, seam[v]);
  [key[s] === id("skin") ? 1 : 0, Math.max(info[s * 8 + 1], key[s] === id("tendon") || key[s] === id("bone") ? 1 : 0), info[s * 8 + 3], shade[v]].forEach((value, k) => view.setUint8(o + 20 + k, Math.round(Math.min(1, Math.max(0, value)) * 255)));
  const best = [0, 1, 2, 3, 4, 5, 6, 7].map((j) => [weight[s * 8 + j], joint[s * 8 + j]]).sort((a, b) => b[0] - a[0]).slice(0, 4);
  const total = best.reduce((sum, [w]) => sum + w, 0);
  const rounded = best.map(([w]) => Math.round((w / total) * 255));
  rounded[0] += 255 - rounded.reduce((sum, w) => sum + w, 0);
  best.forEach(([, j], k) => { view.setUint8(o + 24 + k, j); view.setUint8(o + 28 + k, rounded[k]); });
}
let lowest = 9, highest = -9;
for (let i = 0; i < count * 3; i++) { lowest = Math.min(lowest, position[i]); highest = Math.max(highest, position[i]); }
if (highest > 9.5 || lowest < -9.5) throw new Error(`The model is bigger than the packing allows: ${lowest} to ${highest}`);

const [points, order] = [MeshoptEncoder.encodeVertexBuffer(packed, vertices, STRIDE), MeshoptEncoder.encodeIndexBuffer(new Uint8Array(simple.buffer, 0, simple.length * 4), simple.length, 4)];
const to = "public/figures/model";
mkdirSync(to, { recursive: true });
writeFileSync(`${to}/body.bin`, Buffer.concat([points, order]));
const short = (list) => list.map((value) => Number(value.toFixed(4)));
writeFileSync(`${to}/body.json`, JSON.stringify({ vertices, indices: simple.length, points: points.length, position: POSITION, fibre: FIBRE, keys, bones: model.bones.map(({ n: name, p, h, t }) => ({ name, parent: p, head: short(h), tail: short(t) })) }));
console.log(`${((points.length + order.length) / 1e6).toFixed(2)} MB`);
