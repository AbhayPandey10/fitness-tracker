import { readFileSync } from "node:fs";
import { Matrix4, Vector3 } from "three";
import { loadBody } from "@/features/exercises/figure/body";
import type { Prop } from "@/features/exercises/figure/props";
import type { Solved } from "@/features/exercises/figure/rig";

/** The real phone model, so tests know where the skin is and not only the bones. */
export async function loadSkin() {
  const online = globalThis.fetch;
  globalThis.fetch = (async (address: string) => new Response(readFileSync(`public${address.split("?")[0]}`))) as typeof fetch;
  const { mesh, rig } = await loadBody(true).finally(() => { globalThis.fetch = online; });
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, { count: number; getX: (i: number) => number; getComponent: (i: number, k: number) => number }>;
  const triangles = mesh.geometry.index!.count / 3;
  const rest = Float64Array.from({ length: position!.count * 3 }, (_, i) => position!.getComponent(Math.floor(i / 3), i % 3));
  const [bones, weights] = [skinIndex!, skinWeight!].map((from) => Float64Array.from({ length: position!.count * 4 }, (_, i) => from.getComponent(Math.floor(i / 4), i % 4))) as [Float64Array, Float64Array];
  const one = new Vector3(1, 1, 1);
  /** Which bone moves this point most. */
  const boneOf = (i: number) => { let best = 0; for (let k = 1; k < 4; k++) if (weights[i * 4 + k]! > weights[i * 4 + best]!) best = k; return rig.bones[bones[i * 4 + best]!]!.name; };
  const place = ({ pos, rot }: Solved) => {
    const all = rig.bones.map(({ name, head }) => new Matrix4().compose(pos[name]!, rot[name]!, one).multiply(new Matrix4().makeTranslation(-head.x, -head.y, -head.z)).elements);
    const out = new Float64Array(rest.length);
    for (let i = 0; i < rest.length / 3; i++) {
      const [x, y, z] = [rest[i * 3]!, rest[i * 3 + 1]!, rest[i * 3 + 2]!];
      for (let k = 0; k < 4; k++) {
        const weight = weights[i * 4 + k]!;
        if (!weight) continue;
        const e = all[bones[i * 4 + k]!]!;
        for (let axis = 0; axis < 3; axis++) out[i * 3 + axis]! += weight * (e[axis]! * x + e[axis + 4]! * y + e[axis + 8]! * z + e[axis + 12]!);
      }
    }
    return out;
  };
  return { place, boneOf, triangles };
}

/** How deep the deepest point is inside a thing, and which one. Negative is the gap to the nearest point. */
export function depthIn(skin: Float64Array, { object, solids }: Prop) {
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
