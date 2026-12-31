import { BoxGeometry, BufferAttribute, Color, CylinderGeometry, Euler, Group, LatheGeometry, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector2, Vector3, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { P3, Solved } from "../rig";

/** A thing in the picture. `place` moves it to suit the body, for every picture. */
export type Prop = {
  object: Group;
  place?: (body: Solved) => void;
  /** Where it shades the floor, in its own space, and how wide. */
  shade: [Vector3, number][];
  /** Its plain shapes, so tests can tell when the body goes through it. */
  solids: Solid[];
  /** Pieces that move by themselves, such as a lever or a handle, and bands or cables, for the same tests. */
  parts?: Pick<Prop, "object" | "solids">[];
  strands?: { readonly line: readonly Vector3[] }[];
  /** The part the camera must make room for, if not all of it. Bands and cables follow the hands and feet, so they need none. */
  frame?: Group | null;
};
/** A box, or a round bar along its y. `size` is half of each side, or radius, half the length, radius. */
export type Solid = { round: boolean; size: P3; inside: Matrix4 };

/** Quiet colours that match the backpack, in light and dark. */
export const PAINT = { pad: "#34383d", frame: "#6a7075", steel: "#a6abae", rubber: "#25282b", wood: "#8d8a85", band: "#5d7683", cable: "#7d8388" } as const;
export type Paint = keyof typeof PAINT;

const UP = new Vector3(0, 1, 0);
export const vec = ([x, y, z]: P3) => new Vector3(x, y, z);

/** Builds a thing from plain shapes and joins them, so each thing is drawn in one or two goes however many parts it has. */
export class Kit {
  private readonly parts: Record<"matte" | "metal", BufferGeometry[]> = { matte: [], metal: [] };
  private readonly solids: Solid[] = [];
  private readonly shade: [Vector3, number][] = [];

  private add(geometry: BufferGeometry, matrix: Matrix4, paint: Paint) {
    const part = geometry.index ? geometry.toNonIndexed() : geometry;
    part.applyMatrix4(matrix);
    part.deleteAttribute("uv");
    const { r, g, b } = new Color(PAINT[paint]);
    const colours = new Float32Array(part.getAttribute("position").count * 3);
    for (let i = 0; i < colours.length; i += 3) colours.set([r, g, b], i);
    part.setAttribute("color", new BufferAttribute(colours, 3));
    this.parts[paint === "steel" ? "metal" : "matte"].push(part);
  }

  /** `round` softens the corners. `turn` is in degrees. */
  box(size: P3, at: P3, paint: Paint, { round = 0, turn = [0, 0, 0], solid = true }: { round?: number; turn?: P3; solid?: boolean } = {}) {
    const [x, y, z] = turn.map((angle) => (angle * Math.PI) / 180) as P3;
    const matrix = new Matrix4().compose(vec(at), new Quaternion().setFromEuler(new Euler(x, y, z)), new Vector3(1, 1, 1));
    this.add(round ? new RoundedBoxGeometry(...size, 2, round) : new BoxGeometry(...size), matrix, paint);
    if (solid) this.solids.push({ round: false, size: size.map((side) => side / 2) as P3, inside: matrix.clone().invert() });
    return this;
  }

  /** A round bar from one place to another. */
  rod(from: P3, to: P3, radius: number, paint: Paint, { sides = 10, solid = true }: { sides?: number; solid?: boolean } = {}) {
    return this.turned(from, to, [[radius, 0], [radius, 1]], paint, sides, solid);
  }

  /** A round shape along a line: pairs of radius and how far along, from 0 to 1. */
  turned(from: P3, to: P3, outline: [number, number][], paint: Paint, sides = 16, solid = true) {
    const way = vec(to).sub(vec(from));
    const long = way.length();
    const matrix = new Matrix4().compose(vec(from).addScaledVector(way, 0.5), new Quaternion().setFromUnitVectors(UP, way.normalize()), new Vector3(1, 1, 1));
    const plain = outline.length === 2 && outline[0]![0] === outline[1]![0];
    const wide = Math.max(...outline.map(([radius]) => radius));
    this.add(plain ? new CylinderGeometry(wide, wide, long, sides) : new LatheGeometry([[0, outline[0]![1]], ...outline, [0, outline.at(-1)![1]]].map(([radius, along]) => new Vector2(radius, (along! - 0.5) * long)), sides), matrix, paint);
    if (solid) this.solids.push({ round: true, size: [wide, long / 2, wide], inside: matrix.clone().invert() });
    return this;
  }

  /** A soft shadow on the floor under this spot, if it is low enough. */
  shadow(at: P3, wide: number) {
    this.shade.push([vec(at), wide]);
    return this;
  }

  build(place?: Prop["place"]): Prop {
    const object = new Group();
    for (const [kind, parts] of Object.entries(this.parts)) {
      if (!parts.length) continue;
      // Made here and not shared: a material holds on to every stage that has drawn it, even closed ones.
      const material = new MeshStandardMaterial(kind === "metal" ? { vertexColors: true, roughness: 0.42, metalness: 0.35 } : { vertexColors: true, roughness: 0.8 });
      const mesh = new Mesh(mergeVertices(mergeGeometries(parts)), material);
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
    }
    return { object, place, shade: this.shade, solids: this.solids };
  }
}
