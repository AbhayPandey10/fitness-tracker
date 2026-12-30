import { CapsuleGeometry, CatmullRomCurve3, Group, Matrix4, Mesh, MeshStandardMaterial, TubeGeometry, Vector3, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Prop } from "./kit";

const tube = (points: number[][], radius: number, closed = false) => new TubeGeometry(new CatmullRomCurve3(points.map(([x, y, z]) => new Vector3(x, y, z)), closed, "catmullrom", 0.35), 20, radius, 6, closed);

/** Rounds a box into a full, slightly heavy bag: fuller low down, narrower at the top. */
function soften(geometry: BufferGeometry, height: number) {
  const at = geometry.attributes.position!;
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i) / (height / 2);
    const [width, depth] = [1 - 0.1 * Math.max(0, y) ** 2 - 0.05 * Math.max(0, -y) ** 3, 1 - 0.3 * Math.max(0, y) ** 2 + 0.07 * Math.max(0, -y)];
    at.setX(i, at.getX(i) * width);
    at.setZ(i, at.getZ(i) * depth);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function backpack() {
  // Made here and not shared: a material holds on to every stage that has drawn it, even closed ones.
  const fabric = new MeshStandardMaterial({ color: "#2f3338", roughness: 0.86 });
  const panel = new MeshStandardMaterial({ color: "#3b4046", roughness: 0.8 });
  const trim = new MeshStandardMaterial({ color: "#17191b", roughness: 0.6 });
  const metal = new MeshStandardMaterial({ color: "#b9bdc0", roughness: 0.3, metalness: 0.8 });
  const bag = new Group();
  const add = (geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0) => {
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    bag.add(mesh);
    return mesh;
  };
  add(soften(new RoundedBoxGeometry(2.5, 3.7, 1.35, 4, 0.55), 3.7), fabric);
  add(soften(new RoundedBoxGeometry(1.95, 1.75, 0.6, 4, 0.28), 1.75), panel, 0, -0.68, 0.72);
  // Zips, a pull tab, a carry loop and the two shoulder straps against the chest.
  add(tube([[-1.12, -0.5, 0.5], [-1.1, 0.7, 0.47], [-0.78, 1.42, 0.38], [0, 1.6, 0.34], [0.78, 1.42, 0.38], [1.1, 0.7, 0.47], [1.12, -0.5, 0.5]], 0.035), trim);
  add(tube([[-0.8, -0.16, 0.96], [0, -0.1, 1], [0.8, -0.16, 0.96]], 0.03), trim);
  add(new CapsuleGeometry(0.045, 0.2, 2, 6), metal, 0.78, -0.3, 1);
  add(tube([[-0.34, 1.72, -0.18], [-0.28, 2.08, -0.2], [0, 2.18, -0.2], [0.28, 2.08, -0.2], [0.34, 1.72, -0.18]], 0.075), trim);
  for (const side of [-1, 1]) add(tube([[side * 0.5, 1.5, -0.5], [side * 0.72, 0.9, -0.82], [side * 0.78, -0.2, -0.86], [side * 0.9, -1.3, -0.6]], 0.13), trim);
  return bag;
}

/** Hugged to the chest, hanging low from both hands, or hanging from one hand. The carry loop is 2.1 above its middle. */
export function pack(held: "chest" | "low" | "L" | "R"): Prop {
  const object = backpack();
  const [middle, loop, side] = [new Vector3(), new Vector3(0, 2.1, -0.2), new Vector3()];
  return {
    object, shade: [[new Vector3(), 1.2]], solids: [{ round: false, size: [1.15, 1.75, 0.7], inside: new Matrix4() }],
    place: (body) => {
      if (held === "chest") {
        middle.addVectors(body.palm.L, body.palm.R).multiplyScalar(0.5);
        object.position.copy(middle).add(new Vector3(0, 0.1, -0.12));
        object.quaternion.identity().slerp(body.rot.spine01!, 0.55);
        return;
      }
      // It hangs straight down from whatever holds the loop.
      if (held === "low") middle.addVectors(body.grip.L, body.grip.R).multiplyScalar(0.5);
      else middle.copy(body.grip[held]);
      side.set(1, 0, 0).applyQuaternion(body.hold[held === "R" ? "R" : "L"]);
      object.rotation.set(0, held === "low" ? 0 : Math.atan2(-side.z, side.x), 0);
      object.position.copy(middle).sub(loop.set(0, 2.1, -0.2).applyQuaternion(object.quaternion));
    },
  };
}
