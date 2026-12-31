import { Vector3, type Mesh } from "three";
import type { Solved } from "../rig";
import { attachment } from "./held";
import { Kit, type Prop } from "./kit";
import { Strand } from "./strand";

/** Where a thing stands: x and z on the floor, and how far it is turned to the person's left. Unturned things face forward, as the person does. */
export type Spot = { at?: [number, number]; turn?: number };
export function stand(prop: Prop, { at = [0, 0], turn = 0 }: Spot): Prop {
  prop.object.position.set(at[0], 0, at[1]);
  prop.object.rotation.y = (turn * Math.PI) / 180;
  return prop;
}

/** Its back is behind the seat, at z -1.9. */
export function chair(): Prop {
  const kit = new Kit().box([4, 0.35, 4], [0, 4.33, 0], "wood", { round: 0.12 }).box([3.9, 1.7, 0.25], [0, 7.75, -1.85], "wood", { round: 0.1 });
  for (const x of [-1.75, 1.75]) kit.box([0.32, 4.2, 0.32], [x, 2.1, 1.7], "wood").box([0.32, 8.4, 0.32], [x, 4.2, -1.82], "wood").shadow([x, 0, 1.7], 0.45).shadow([x, 0, -1.8], 0.45);
  return kit.build();
}

/**
 * A padded bench along z with the head end behind. Flat unless `back` raises the back rest by that many degrees, hinged where the seat ends at z 0.
 * `height` is the top of the pad.
 */
export function bench(height: number, back: number, length: number, width: number): Prop {
  const kit = new Kit();
  const middle = height - 0.35;
  const legs = (z: number, top: number) => kit.box([0.35, top, 0.35], [0, top / 2, z], "frame").box([width * 0.95, 0.25, 0.4], [0, 0.13, z], "frame").shadow([-width / 3, 0, z], 0.5).shadow([width / 3, 0, z], 0.5);
  if (!back) {
    kit.box([width, 0.7, length], [0, middle, 0], "pad", { round: 0.2 });
    legs(length / 2 - 1, middle); legs(1 - length / 2, middle);
    return kit.box([0.35, 0.3, length - 2], [0, middle - 0.45, 0], "frame").build();
  }
  const rise = (back * Math.PI) / 180;
  const long = length - 3.4;
  kit.box([width, 0.7, 3.4], [0, middle, 1.7], "pad", { round: 0.2 });
  // The back rest turns about the corner where its top meets the seat's.
  const from = [0, height + Math.sin(rise) * (long / 2 + 0.1) - Math.cos(rise) * 0.35, -Math.cos(rise) * (long / 2 + 0.1) - Math.sin(rise) * 0.35] as const;
  kit.box([width, 0.7, long], [...from], "pad", { round: 0.2, turn: [back, 0, 0] });
  legs(2.6, middle);
  const far = -Math.max(1.2, Math.cos(rise) * long * 0.55);
  legs(far, height + Math.tan(Math.min(rise, 0.9)) * -far - 0.7 / Math.cos(Math.min(rise, 0.9)));
  return kit.box([0.35, 0.25, 2.6 - far], [0, 0.4, (2.6 + far) / 2], "frame").build();
}

/** Two uprights with hooks for a barbell and safety arms that catch it, both at the height the bar would rest. The arms reach forward. */
export function rack(hooks: number, arms: number): Prop {
  const kit = new Kit().box([10.2, 0.3, 0.4], [0, 0.15, -1.6], "frame");
  for (const x of [-4.9, 4.9]) {
    kit.box([0.4, hooks + 0.8, 0.4], [x, (hooks + 0.8) / 2, -1.6], "frame").box([0.4, 0.25, 5], [x, 0.13, 0.4], "frame");
    kit.box([0.3, 0.2, 0.6], [x, hooks - 0.25, -1.15], "frame").box([0.3, 0.45, 0.12], [x, hooks - 0.05, -0.85], "frame");
    kit.box([0.3, 0.35, 4.2], [x, arms - 0.32, 0.6], "frame").box([0.3, 0.35, 0.15], [x, arms - 0.05, 2.65], "frame").shadow([x, 0, -1.4], 0.6).shadow([x, 0, 1.4], 0.6);
  }
  return kit.build();
}

export function table(height: number, size: [number, number]): Prop {
  const [wide, deep] = size;
  const kit = new Kit().box([wide, 0.4, deep], [0, height - 0.2, 0], "wood", { round: 0.12 });
  for (const x of [-1, 1]) for (const z of [-1, 1]) kit.box([0.45, height - 0.4, 0.45], [x * (wide / 2 - 0.4), (height - 0.4) / 2, z * (deep / 2 - 0.4)], "wood").shadow([x * (wide / 2 - 0.4), 0, z * (deep / 2 - 0.4)], 0.5);
  return kit.build();
}

export function step(height: number, size: [number, number]): Prop {
  const [wide, deep] = size;
  const kit = new Kit().box([wide, height, deep], [0, height / 2, 0], "frame", { round: 0.15 });
  for (const x of [-1, 0, 1]) for (const z of [-1, 1]) kit.shadow([(x * wide) / 2.4, 0.3, (z * deep) / 3], 1);
  return kit.build();
}

/** A bar between two posts. The middle of the bar is at `height`. */
export function pullupBar(height: number): Prop {
  const kit = new Kit().rod([-5.6, height, 0], [5.6, height, 0], 0.14, "steel");
  for (const x of [-5.6, 5.6]) kit.box([0.4, height + 0.4, 0.4], [x, (height + 0.4) / 2, 0], "frame").box([0.4, 0.25, 4], [x, 0.13, 0], "frame").shadow([x, 0, 1], 0.6).shadow([x, 0, -1], 0.6);
  return kit.build();
}

/** A door in the person's way, facing them. It has no back, so it never hides the person when the figure turns. `anchor` is the height a band is fixed at. */
export function door(anchor?: number): Prop {
  const kit = new Kit();
  for (const x of [-3.75, 3.75]) kit.box([0.5, 20.4, 0.5], [x, 10.2, 0.25], "wood");
  kit.box([8, 0.5, 0.5], [0, 20.45, 0.25], "wood").box([7, 20.2, 0.2], [0, 10.1, 0.25], "wood", { solid: true }).rod([2.7, 9.6, 0], [2.7, 9.6, -0.35], 0.12, "steel", { sides: 8 }).rod([2.75, 9.6, -0.35], [1.6, 9.6, -0.35], 0.12, "steel", { sides: 8 });
  if (anchor !== undefined) kit.box([0.8, 0.35, 0.25], [0, anchor, 0.05], "rubber", { round: 0.08, solid: false });
  const prop = kit.shadow([-2, 0, 0.2], 0.8).shadow([0, 0, 0.2], 0.8).shadow([2, 0, 0.2], 0.8).build();
  openBack(prop);
  return prop;
}
export function wall(height: number): Prop {
  const prop = new Kit().box([9, height, 0.3], [0, height / 2, 0.15], "wood").shadow([-3, 0, 0], 0.8).shadow([0, 0, 0], 0.8).shadow([3, 0, 0], 0.8).build();
  openBack(prop);
  return prop;
}
/** Takes away the triangles that face away from the person. */
function openBack({ object }: Prop) {
  for (const mesh of object.children) {
    const { geometry } = mesh as Mesh;
    const [index, normal, at] = [geometry.getIndex()!, geometry.getAttribute("normal"), geometry.getAttribute("position")];
    const kept: number[] = [];
    for (let i = 0; i < index.count; i += 3) { const points = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]; if (!points.every((point) => normal.getZ(point) > 0.9 && at.getZ(point) > 0.19)) kept.push(...points); }
    geometry.setIndex(kept);
  }
}

export type End = "bar" | "short-bar" | "neutral" | "rope" | "handle";
/** A weight stack with a pulley at `pulley`, facing the person, and a cable to one or both hands. The pulley is above its spot. */
export function cableMachine(spot: Spot, pulley: number, end: End, to: "hands" | "L" | "R"): Prop {
  const top = Math.max(pulley + 1, 12);
  const kit = new Kit().box([3.6, 0.35, 0.5], [0, top, 1], "frame").box([4, 0.3, 1.8], [0, 0.15, 1], "frame", { round: 0.08 }).box([0.3, 0.3, 1.1], [0, pulley, 0.55], "frame");
  for (const x of [-1.6, 1.6]) kit.box([0.35, top, 0.4], [x, top / 2, 1], "frame").rod([x * 0.62, 0.3, 1], [x * 0.62, top, 1], 0.06, "steel", { sides: 6, solid: false });
  for (let i = 0; i < 9; i++) kit.box([2.4, 0.42, 0.9], [0, 0.55 + i * 0.46, 1], "rubber");
  kit.rod([-0.12, pulley, 0], [0.12, pulley, 0], 0.4, "rubber", { sides: 16 }).rod([0, 4.6, 1], [0, top, 1], 0.045, "cable", { sides: 5, solid: false }).shadow([-1.4, 0, 1], 0.9).shadow([0, 0, 1], 0.9).shadow([1.4, 0, 1], 0.9);
  const machine = stand(kit.build(), spot);
  machine.object.updateMatrixWorld();
  const from = new Vector3(0, pulley + (pulley > 9 ? -0.4 : 0.4), 0).applyMatrix4(machine.object.matrixWorld);
  const held = attachment(end, to, from);
  const cable = new Strand(2, 0.06, "cable");
  const ropes = end === "rope" ? (["L", "R"] as const).map((side) => ({ side, strand: new Strand(3, 0.13, "rubber") })) : [];
  // The hands' end moves in the room, not with the machine.
  const all = new Kit().build();
  all.object.add(machine.object, held.object, cable.mesh, ...ropes.map(({ strand }) => strand.mesh));
  return {
    ...all,
    parts: [held],
    strands: [cable, ...ropes.map(({ strand }) => strand)],
    frame: machine.object,
    shade: machine.shade.map(([at, wide]) => [at.clone().applyMatrix4(machine.object.matrixWorld), wide]),
    solids: machine.solids.map(({ inside, ...rest }) => ({ ...rest, inside: inside.clone().multiply(machine.object.matrixWorld.clone().invert()) })),
    place: (body: Solved) => {
      held.place!(body);
      cable.set([from, held.ring]);
      for (const { side, strand } of ropes) {
        const grip = body.grip[side];
        const tail = new Vector3(side === "L" ? 1 : -1, 0, 0).applyQuaternion(body.hold[side]);
        if (tail.dot(grip.clone().sub(held.ring)) < 0) tail.negate();
        strand.set([held.ring, grip, grip.clone().addScaledVector(tail, 0.9)]);
      }
    },
  };
}

/** The seat of a pulldown or row, with an optional pad over the thighs at that height and distance. `height` is the top of the seat. */
export function seat(height: number, thighs?: [number, number]): Prop {
  const kit = new Kit().box([2.9, 0.7, 3.2], [0, height - 0.35, 0], "pad", { round: 0.2 }).box([0.5, height - 0.7, 0.5], [0, (height - 0.7) / 2, 0], "frame").box([2.6, 0.25, 2.2], [0, 0.13, 0], "frame").shadow([0, 0, 0], 1);
  if (thighs) kit.rod([-2, ...thighs], [2, ...thighs], 0.45, "pad", { sides: 14 }).box([0.35, thighs[0], 0.35], [0, thighs[0] / 2, thighs[1] + 0.6], "frame");
  return kit.build();
}
/** Two plates for the feet of a row. `tilt` is how far their tops lean away, in degrees. */
export function footplate(height: number, tilt: number): Prop {
  const kit = new Kit().box([0.4, 0.3, 3], [0, 0.15, 0.6], "frame").shadow([0, 0, 0.5], 0.8);
  for (const x of [-1.15, 1.15]) kit.box([1.4, 2.6, 0.25], [x, height, 0], "frame", { round: 0.08, turn: [tilt, 0, 0] });
  return kit.box([2.8, 0.3, 0.3], [0, height, 0.35], "frame").box([0.3, height, 0.3], [0, height / 2, 0.5], "frame").build();
}

/** A machine with a seat whose top is at 5.3 and front edge at z 3, and a padded lever that turns about the knees and stays on the shins. */
export function legMachine(kind: "extension" | "curl"): Prop {
  const kit = new Kit().box([3, 0.7, 5.4], [0, 4.95, 0.3], "pad", { round: 0.2 }).box([3, 5.6, 0.7], [0, 7.9, -2.75], "pad", { round: 0.2, turn: [-10, 0, 0] }).box([3.4, 0.3, 5], [0, 0.15, -0.6], "frame").shadow([-1, 0, -2], 1).shadow([1, 0, -2], 1).shadow([-1, 0, 1], 1).shadow([1, 0, 1], 1);
  for (const x of [-1.2, 1.2]) kit.box([0.35, 4.6, 0.35], [x, 2.3, -1.6], "frame").box([0.35, 4.6, 0.35], [x, 2.3, 0.6], "frame");
  // Each grip is held at its ends only, so fingers fit all the way round.
  for (const side of [-1, 1]) {
    kit.rod([side * 2, 5.35, -1.8], [side * 2, 5.35, 0.4], 0.16, "rubber");
    for (const z of [-1.8, 0.4]) kit.box([0.85, 0.3, 0.2], [side * 1.75, 5.3, z], "frame");
  }
  if (kind === "curl") kit.rod([-1.9, 7.15, 2.6], [1.9, 7.15, 2.6], 0.42, "pad", { sides: 14 }).box([0.25, 2.6, 0.3], [2.05, 6.1, 2.6], "frame");
  const lever = new Kit().rod([-1.7, 0, 0], [1.7, 0, 0], 0.42, "pad", { sides: 16 }).rod([-2.3, 0, 0], [2.3, 0, 0], 0.1, "steel", { sides: 8 }).build();
  const arm = new Kit().box([0.25, 1, 0.3], [2.3, 0.5, 0], "frame", { solid: false }).build();
  const base = kit.build();
  const [ankle, knee, shin, front] = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  base.object.add(lever.object, arm.object);
  return {
    ...base,
    parts: [lever],
    place: ({ pos, knee: ways }) => {
      ankle.addVectors(pos["foot.L"]!, pos["foot.R"]!).multiplyScalar(0.5);
      knee.addVectors(pos["lowerleg01.L"]!, pos["lowerleg01.R"]!).multiplyScalar(0.5);
      shin.subVectors(ankle, knee).normalize();
      front.addVectors(ways.L, ways.R);
      front.addScaledVector(shin, -front.dot(shin)).normalize();
      const pad = kind === "extension" ? [-0.75, 0.88] : [-0.35, -0.9];
      lever.object.position.copy(ankle).addScaledVector(shin, pad[0]!).addScaledVector(front, pad[1]!);
      arm.object.position.set(0, knee.y, knee.z);
      const way = lever.object.position.clone().sub(arm.object.position).setX(0);
      arm.object.scale.y = way.length();
      arm.object.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), way.normalize());
    },
  };
}

/** A folded towel under both heels, sliding with them. */
export function towel(): Prop {
  const prop = new Kit().box([3.6, 0.14, 2], [0, 0.07, 0], "band", { round: 0.05, solid: false }).build(({ pos }) => { prop.object.position.z = (pos["foot.L"]!.z + pos["foot.R"]!.z) / 2 - 0.3; });
  return prop;
}
