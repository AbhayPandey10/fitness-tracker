import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "three";
import { loadBody } from "@/features/exercises/figure/body";
import type { Prop } from "@/features/exercises/figure/props";
import type { Solved } from "@/features/exercises/figure/rig";

/** The real phone model, so tests know where the skin is and not only the bones. */
export async function loadSkin() {
  const online = globalThis.fetch;
  globalThis.fetch = (async (address: string) => new Response(readFileSync(`public${address.split("?")[0]}`))) as typeof fetch;
  const body = await loadBody(true).finally(() => { globalThis.fetch = online; });
  const { mesh, rig } = body;
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, { count: number; getX: (i: number) => number; getComponent: (i: number, k: number) => number }>;
  const triangles = mesh.geometry.index!.count / 3;
  const rest = Float64Array.from({ length: position!.count * 3 }, (_, i) => position!.getComponent(Math.floor(i / 3), i % 3));
  const [bones, weights] = [skinIndex!, skinWeight!].map((from) => Float64Array.from({ length: position!.count * 4 }, (_, i) => from.getComponent(Math.floor(i / 4), i % 4))) as [Float64Array, Float64Array];
  const direction = mesh.geometry.getAttribute("normal");
  const outward = Float64Array.from({ length: rest.length }, (_, i) => direction.getComponent(Math.floor(i / 3), i % 3));
  const one = new Vector3(1, 1, 1);
  /** Which bone moves this point most. */
  const boneOf = (i: number) => { let best = 0; for (let k = 1; k < 4; k++) if (weights[i * 4 + k]! > weights[i * 4 + best]!) best = k; return rig.bones[bones[i * 4 + best]!]!.name; };
  const move = ({ pos, rot }: Solved, from: Float64Array, carried: 0 | 1) => {
    const all = rig.bones.map(({ name, head }) => new Matrix4().compose(pos[name]!, rot[name]!, one).multiply(new Matrix4().makeTranslation(-head.x, -head.y, -head.z)).elements);
    const out = new Float64Array(rest.length);
    for (let i = 0; i < rest.length / 3; i++) {
      const [x, y, z] = [from[i * 3]!, from[i * 3 + 1]!, from[i * 3 + 2]!];
      for (let k = 0; k < 4; k++) {
        const weight = weights[i * 4 + k]!;
        if (!weight) continue;
        const e = all[bones[i * 4 + k]!]!;
        for (let axis = 0; axis < 3; axis++) out[i * 3 + axis]! += weight * (e[axis]! * x + e[axis + 4]! * y + e[axis + 8]! * z + carried * e[axis + 12]!);
      }
    }
    return out;
  };
  /** Where every point is, and which way the skin faces there. */
  const place = (solved: Solved) => move(solved, rest, 1);
  const facing = (solved: Solved) => move(solved, outward, 0);
  return { body, place, facing, boneOf, triangles, corners: mesh.geometry.index!.array };
}

/** How deep the deepest point is inside a thing, and which one. Negative is the gap to the nearest point. */
export function depthIn(skin: Float64Array, { object, solids }: Pick<Prop, "object" | "solids">) {
  object.updateMatrixWorld(true);
  const world = object.matrixWorld.clone().invert();
  let [deepest, point] = [-Infinity, -1];
  for (const { round, size, inside } of solids) {
    const e = inside.clone().multiply(world).elements;
    for (let i = 0; i < skin.length; i += 3) {
      const [x, y, z] = [skin[i]!, skin[i + 1]!, skin[i + 2]!];
      const at = [0, 1, 2].map((axis) => Math.abs(e[axis]! * x + e[axis + 4]! * y + e[axis + 8]! * z + e[axis + 12]!));
      const over = round ? [Math.hypot(at[0]!, at[2]!) - size[0], at[1]! - size[1]] : at.map((value, axis) => value - size[axis]!);
      const most = Math.max(...over);
      const depth = most < 0 ? -most : -Math.hypot(...over.map((value) => Math.max(0, value)));
      if (depth > deepest) [deepest, point] = [depth, i / 3];
    }
  }
  return { depth: deepest, point };
}

/** How much of the view from a place is skin seen from behind: about 1 inside the body, and 0 outside. */
function around(at: Vector3, skin: Float64Array, corners: ArrayLike<number>) {
  let sum = 0;
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < corners.length; i += 3) {
    [a, b, c].forEach((to, k) => to.fromArray(skin, corners[i + k]! * 3).sub(at));
    const [x, y, z] = [a.length(), b.length(), c.length()];
    const under = x * y * z + a.dot(b) * z + b.dot(c) * x + c.dot(a) * y;
    sum += 2 * Math.atan2(a.dot(b.cross(c)), under);
  }
  return sum / (4 * Math.PI);
}

/** How deep a band or cable runs under the skin, and where. Its ends in the hands don't count, nor the parts of the body `ignore` names. */
export function buried(line: readonly Vector3[], skin: Float64Array, facing: Float64Array, corners: ArrayLike<number>, hands: Vector3[], ignore: (point: number, height: number) => boolean) {
  let [deepest, point] = [0, -1];
  const at = new Vector3();
  for (let k = 1; k < line.length; k++) {
    const pieces = Math.ceil(line[k]!.distanceTo(line[k - 1]!) / 0.25);
    for (let part = 1; part <= pieces; part++) {
      at.lerpVectors(line[k - 1]!, line[k]!, part / pieces);
      if (hands.some((place) => place.distanceTo(at) < 1.2)) continue;
      let [near, best] = [4, -1];
      for (let i = 0; i < skin.length; i += 3) {
        const far = (skin[i]! - at.x) ** 2 + (skin[i + 1]! - at.y) ** 2 + (skin[i + 2]! - at.z) ** 2;
        if (far < near) [near, best] = [far, i];
      }
      const depth = Math.sqrt(near);
      if (best < 0 || depth <= deepest || ignore(best / 3, at.y)) continue;
      // Skin that faces away means it may be inside. Folds can fool that, so then look all around, which is slower.
      const faces = (skin[best]! - at.x) * facing[best]! + (skin[best + 1]! - at.y) * facing[best + 1]! + (skin[best + 2]! - at.z) * facing[best + 2]!;
      if (faces > 0 && around(at, skin, corners) > 0.5) [deepest, point] = [depth, best / 3];
    }
  }
  return { depth: deepest, point };
}
