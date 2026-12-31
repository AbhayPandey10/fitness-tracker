import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, Mesh, MeshStandardMaterial, Vector3 } from "three";
import type { P3, Solved } from "../rig";
import { PAINT, vec, type Paint, type Prop } from "./kit";

/** A place a band or cable goes through: a fixed point, a hand's grip, under a foot, or a point of the resting model that moves with a bone. */
export type Point = P3 | "handL" | "handR" | "footL" | "footR" | { on: string; at: P3 };

export function find(point: Point, { grip, ball, on }: Solved): Vector3 {
  if (Array.isArray(point)) return vec(point);
  if (typeof point === "object") return on(point.on, point.at);
  const side = point.endsWith("L") ? "L" : "R";
  if (point.startsWith("hand")) return grip[side].clone();
  const under = ball[side].clone();
  // Under the arch, on the floor.
  return under.set(under.x, 0.09, under.z - 0.35);
}

const SIDES = 6;
const BENDS = 5;

/** A round strand through any number of points, with softened corners. Its shape is made once, and only its points move. */
export class Strand {
  readonly mesh: Mesh;
  /** Where its middle runs now. */
  line: readonly Vector3[] = [];
  private readonly rings: number;
  private readonly place: BufferAttribute;
  private readonly normal: BufferAttribute;

  constructor(points: number, private readonly radius: number, paint: Paint) {
    this.rings = 4 + (points - 2) * BENDS;
    const geometry = new BufferGeometry();
    this.place = new BufferAttribute(new Float32Array(this.rings * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    this.normal = new BufferAttribute(new Float32Array(this.rings * SIDES * 3), 3).setUsage(DynamicDrawUsage);
    geometry.setAttribute("position", this.place).setAttribute("normal", this.normal);
    const faces: number[] = [];
    for (let i = 0; i < this.rings - 1; i++) for (let j = 0; j < SIDES; j++) {
      const [a, b] = [i * SIDES + j, i * SIDES + ((j + 1) % SIDES)];
      faces.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
    geometry.setIndex(faces);
    this.mesh = new Mesh(geometry, new MeshStandardMaterial({ color: PAINT[paint], roughness: 0.65 }));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
  }

  set(points: Vector3[]) {
    const line: Vector3[] = [points[0]!, points[0]!];
    for (let i = 1; i < points.length - 1; i++) {
      const [before, at, after] = [points[i - 1]!, points[i]!, points[i + 1]!];
      const [back, on] = [before.clone().sub(at), after.clone().sub(at)];
      const cut = Math.min(0.5, back.length() / 2, on.length() / 2);
      const [start, end] = [back.setLength(cut).add(at), on.setLength(cut).add(at)];
      for (let k = 0; k < BENDS; k++) { const t = k / (BENDS - 1); line.push(start.clone().lerp(at, t).lerp(at.clone().lerp(end, t), t)); }
    }
    line.push(points.at(-1)!, points.at(-1)!);
    this.line = line;
    const side = new Vector3();
    const [way, up, out] = [new Vector3(), new Vector3(), new Vector3()];
    line.forEach((at, i) => {
      way.subVectors(line[Math.min(i + 1, line.length - 1)]!, line[Math.max(i - 1, 0)]!).normalize();
      if (!i) side.set(Math.abs(way.x) > 0.8 ? 0 : 1, Math.abs(way.x) > 0.8 ? 1 : 0, 0);
      side.addScaledVector(way, -side.dot(way)).normalize();
      up.crossVectors(way, side);
      // The first and last rings close the ends.
      const wide = i && i < line.length - 1 ? this.radius : 0;
      for (let j = 0; j < SIDES; j++) {
        const turn = (j / SIDES) * Math.PI * 2;
        out.copy(side).multiplyScalar(Math.cos(turn)).addScaledVector(up, Math.sin(turn));
        this.normal.setXYZ(i * SIDES + j, out.x, out.y, out.z);
        this.place.setXYZ(i * SIDES + j, at.x + out.x * wide, at.y + out.y * wide, at.z + out.z * wide);
      }
    });
    this.place.needsUpdate = this.normal.needsUpdate = true;
  }
}

const isHand = (point: Point) => point === "handL" || point === "handR";
/** The end of a band sticks out of the fist, on the little finger's side. */
const tail = (point: Point, { grip, hold }: Solved) => {
  if (!isHand(point)) return [];
  const side = point === "handL" ? "L" : "R";
  return [new Vector3(side === "L" ? 0.75 : -0.75, 0, 0).applyQuaternion(hold[side]).add(grip[side])];
};
/** A band through its points, in order. */
export function band(path: Point[]): Prop {
  const strand = new Strand(path.length + [path[0]!, path.at(-1)!].filter(isHand).length, 0.1, "band");
  return { object: new Group().add(strand.mesh), frame: null, shade: [], solids: [], strands: [strand], place: (body) => strand.set([...tail(path[0]!, body), ...path.map((point) => find(point, body)), ...tail(path.at(-1)!, body)]) };
}
