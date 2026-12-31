import { Quaternion, Vector3 } from "three";
import type { P3, Solved } from "../rig";
import { Kit, vec, type Prop } from "./kit";

const ALONG = new Vector3(1, 0, 0);
const UP = new Vector3(0, 1, 0);

/** The weight at one end of a dumbbell or bar, with softened rims. */
const plate = (kit: Kit, from: number, to: number, radius: number, sides: number) => {
  const rim = Math.min(0.12 / Math.abs(to - from), 0.25);
  return kit.turned([from, 0, 0], [to, 0, 0], [[radius - 0.12, 0], [radius, rim], [radius, 1 - rim], [radius - 0.12, 1]], "rubber", sides);
};

const dumbbellKit = () => {
  const kit = new Kit().rod([-0.75, 0, 0], [0.75, 0, 0], 0.14, "steel", { sides: 8 });
  for (const side of [-1, 1]) {
    plate(kit, side * 0.62, side * 1.5, 0.68, 16);
    kit.rod([side * 1.5, 0, 0], [side * 1.53, 0, 0], 0.36, "frame", { sides: 14 });
  }
  return kit.shadow([0, 0, 0], 0.8);
};

export function dumbbell(hand: "L" | "R"): Prop {
  const prop = dumbbellKit().build((body) => { prop.object.position.copy(body.grip[hand]); prop.object.quaternion.copy(body.hold[hand]); });
  return prop;
}

/**
 * One dumbbell held upright by both hands, under its top end. `along` is the way its top points when the chest is upright.
 * With `by: "hands"` it lines up with the fingers instead, for the overhead extension.
 */
export function sharedDumbbell(along: P3, by: "chest" | "hands", lean: number): Prop {
  const [way, other] = [new Vector3(), new Vector3()];
  const prop = dumbbellKit().build(({ palm, hold, rot }) => {
    if (by === "hands") way.set(0, 1, 0).applyQuaternion(hold.L).add(other.set(0, 1, 0).applyQuaternion(hold.R)).normalize();
    else way.copy(vec(along)).normalize().applyQuaternion(new Quaternion().slerp(rot.spine01!, lean));
    prop.object.quaternion.setFromUnitVectors(ALONG, way);
    // The palms sit under the top weight.
    prop.object.position.addVectors(palm.L, palm.R).multiplyScalar(0.5).addScaledVector(way, -0.35);
  });
  return prop;
}

const LOADS = { big: [2.25, 0.55, 2], medium: [1.6, 0.5, 1], small: [1.15, 0.45, 1], none: [0, 0, 0] } as const;
export type Load = keyof typeof LOADS;
/** A straight bar through both hands. Big plates put it 2.25 above the floor, as in a gym. */
export function barbell(load: Load, pad: boolean): Prop {
  const [radius, thick, count] = LOADS[load];
  const half = load === "small" || load === "none" ? 6.4 : 8.2;
  const kit = new Kit().rod([-half, 0, 0], [half, 0, 0], 0.14, "steel");
  for (const side of [-1, 1]) {
    const start = half - 0.7 - count * thick;
    for (let i = 0; i < count; i++) plate(kit, side * (start + i * thick), side * (start + (i + 0.96) * thick), radius, 24);
    kit.rod([side * (start - 0.25), 0, 0], [side * start, 0, 0], 0.26, "steel", { sides: 12 });
    kit.rod([side * (half - 0.7), 0, 0], [side * half, 0, 0], 0.2, "steel");
    kit.shadow([side * (start + 0.4), 0, 0], Math.max(0.5, radius * 0.6));
  }
  if (pad) kit.rod([-1.7, 0, 0], [1.7, 0, 0], 0.42, "pad", { sides: 14, solid: false });
  const prop = kit.build((body) => level(prop, body));
  return prop;
}

/** Puts a thing through both hands, lying from the right hand to the left. */
export function level({ object }: Prop, { grip }: Solved) {
  object.position.addVectors(grip.L, grip.R).multiplyScalar(0.5);
  object.quaternion.setFromUnitVectors(ALONG, grip.L.clone().sub(grip.R).normalize());
}

/** Each half of the rope from where it joins the cable to the hand. A rope doesn't stretch, so the join comes closer as the hands part. */
const ROPE = 3.3;
/** What a cable ends in, and where the cable joins it. */
export function attachment(end: "bar" | "short-bar" | "neutral" | "rope" | "handle", to: "hands" | "L" | "R", from: Vector3): Prop & { ring: Vector3 } {
  const ring = new Vector3();
  const pull = new Vector3();
  const kit = new Kit();
  if (end === "bar" || end === "short-bar") {
    const half = end === "bar" ? 5 : 2.1;
    kit.rod([-half, 0, 0], [half, 0, 0], 0.14, "steel", { sides: 8 });
    for (const side of [-1, 1]) kit.rod([side * (half - 1.3), 0, 0], [side * (half + 0.02), 0, 0], 0.17, "rubber", { sides: 10 });
    kit.rod([0, 0, 0], [0, 0.5, 0], 0.1, "steel", { sides: 8 });
  } else if (end === "neutral") {
    // Two short grips side by side, square to the pull, for palms that face each other. The hands go 0.7 from the middle.
    for (const side of [-1, 1]) {
      kit.rod([side * 0.7, 0, -0.65], [side * 0.7, 0, 0.65], 0.14, "rubber");
      for (const z of [-1, 1]) kit.rod([side * 0.7, 0, z * 0.62], [0, 1.3, 0], 0.07, "steel", { sides: 6 });
    }
  } else if (end === "handle") {
    kit.rod([-0.6, 0, 0], [0.6, 0, 0], 0.14, "rubber", { sides: 10 });
    for (const side of [-1, 1]) kit.rod([side * 0.58, 0, 0], [0, 0.95, 0], 0.05, "steel", { sides: 6 });
  }
  const prop = kit.build(({ grip, hold }) => {
    const { object } = prop;
    if (to === "hands") object.position.addVectors(grip.L, grip.R).multiplyScalar(0.5); else object.position.copy(grip[to]);
    pull.subVectors(from, object.position).normalize();
    if (end === "rope") {
      const apart = grip.L.distanceTo(grip.R) / 2;
      const ahead = Math.sqrt(Math.max(0.1, ROPE * ROPE - apart * apart));
      ring.copy(object.position).addScaledVector(pull, Math.min(ahead, from.distanceTo(object.position) - 0.3));
      return;
    }
    const across = to === "hands" ? grip.L.clone().sub(grip.R) : new Vector3(1, 0, 0).applyQuaternion(hold[to]);
    across.normalize();
    // The bar lies in the hands and its fitting faces the pulley.
    const up = pull.clone().addScaledVector(across, -pull.dot(across)).normalize();
    object.quaternion.setFromUnitVectors(ALONG, across);
    const now = UP.clone().applyQuaternion(object.quaternion);
    object.quaternion.premultiply(new Quaternion().setFromUnitVectors(now, up));
    ring.copy(object.position).addScaledVector(up, { handle: 0.95, neutral: 1.3 }[end as string] ?? 0.5);
  }) as Prop & { ring: Vector3 };
  prop.ring = ring;
  return prop;
}
