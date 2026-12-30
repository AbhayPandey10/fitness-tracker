import { Matrix4, Quaternion, Vector3 } from "three";

/**
 * Turns a short description of a pose into the position of every bone. Units are decimetres: x is the person's left, y up, z forward.
 * Hands and feet go where the pose says, and elbows and knees follow. Values without an R are mirrored to the right side.
 */
export type P3 = [number, number, number];
export type Pose = {
  /** Middle of the hips, or for lying poses the height and depth of the shoulders. */
  p?: P3; sh?: [number, number];
  /** Lean, bend of the spine and nod of the head, in degrees. */
  th?: number; sp?: number; nk?: number; rot?: P3;
  /** Hands: where, elbow direction, palm direction, finger direction, open or gripping. */
  H?: P3; HR?: P3; E?: P3; ER?: P3; pn?: P3; pnR?: P3; fd?: P3; fdR?: P3; open?: number; openR?: number;
  /** Feet: where, knee direction, pitch of the foot and of the toes. */
  F?: P3; FR?: P3; K?: P3; KR?: P3; fp?: number; fpR?: number; tp?: number; tpR?: number;
  /** Degrees the toes point outwards, for feet that have a pitch. */
  ft?: number;
};
export type BoneData = { name: string; parent: string | null; head: number[]; tail: number[] };
type Bone = { name: string; parent: string | null; head: Vector3; offset: Vector3 };
type Side = "L" | "R";
type Limb = Record<"shoulder" | "elbow" | "wrist" | "upperArm" | "foreArm" | "flex" | "hand" | "palmOut" | "palm" | "hip" | "knee" | "ankle" | "thigh" | "shin", Vector3>;
export type Solved = { pos: Record<string, Vector3>; rot: Record<string, Quaternion>; palm: Record<Side, Vector3>; sole: Record<Side, Vector3>; shoulder: Record<Side, Vector3>; hip: Record<Side, Vector3>; chest: (point: P3) => Vector3 };

const v = (a: readonly number[]) => new Vector3(a[0], a[1], a[2]);
const RAD = Math.PI / 180;
const pitch = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), degrees * RAD);
const between = (a: Quaternion, amount: number) => new Quaternion().slerp(a, amount);
const mirror = (a: P3): P3 => [-a[0], a[1], a[2]];
const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t;

function basis(along: Vector3, front: Vector3) {
  const d = along.clone().normalize();
  const f = front.clone().addScaledVector(d, -front.dot(d)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(d, f, d.clone().cross(f)));
}
const turn = (d0: Vector3, f0: Vector3, d: Vector3, f: Vector3) => basis(d, f).multiply(basis(d0, f0).invert());

/** Places the middle joint of an arm or leg so both parts keep their length. */
function bend(from: Vector3, target: Vector3, l1: number, l2: number, towards: Vector3) {
  const d = target.clone().sub(from);
  const length = Math.min(d.length(), (l1 + l2) * 0.9985);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + length * length) / (2 * length);
  const pole = towards.clone().addScaledVector(d, -towards.dot(d)).normalize();
  return { joint: from.clone().addScaledVector(d, x).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - x * x))), end: from.clone().addScaledVector(d, length), pole };
}

export class Rig {
  readonly bones: Bone[];
  private readonly byName = new Map<string, Bone>();
  private readonly rest: Record<Side, Limb>;

  /** The finger bones, and how far each bends in a full grip. */
  private readonly fingers: Record<Side, { name: string; parent: string; full: number }[]>;
  private readonly toes: Record<Side, string[]>;

  constructor(data: BoneData[]) {
    this.bones = data.map(({ name, parent, head }) => ({ name, parent, head: v(head), offset: new Vector3() }));
    for (const bone of this.bones) this.byName.set(bone.name, bone);
    for (const { parent, head, offset } of this.bones) if (parent) offset.copy(head).sub(this.head(parent));
    const fingers = (side: Side) => this.bones.filter(({ name }) => name.endsWith(`.${side}`) && /^(meta|finger)/.test(name)).map(({ name, parent }) => {
      const part = /^finger(\d)-(\d)/.exec(name);
      return { name, parent: parent!, full: !part ? 0 : part[1] === "1" ? (part[2] === "1" ? 25 : 35) : [0, 62, 88, 60][Number(part[2])]! };
    });
    const toes = (side: Side) => this.bones.filter(({ name }) => name.startsWith("toe") && name.endsWith(`.${side}`)).map(({ name }) => name);
    this.fingers = { L: fingers("L"), R: fingers("R") };
    this.toes = { L: toes("L"), R: toes("R") };
    this.rest = { L: this.measure("L"), R: this.measure("R") };
  }

  private head(name: string) {
    const bone = this.byName.get(name);
    if (!bone) throw new Error(`The model has no bone called ${name}`);
    return bone.head;
  }

  private measure(side: Side): Limb {
    const at = (name: string) => this.head(`${name}.${side}`);
    const [shoulder, elbow, wrist] = [at("upperarm01"), at("lowerarm01"), at("wrist")];
    const upperArm = elbow.clone().sub(shoulder);
    const foreArm = wrist.clone().sub(elbow);
    const flex = foreArm.clone().addScaledVector(upperArm, -foreArm.dot(upperArm) / upperArm.lengthSq()).normalize();
    const knuckle = at("finger3-1");
    const hand = knuckle.clone().sub(wrist);
    const palmOut = at("finger2-1").clone().sub(at("finger5-1")).cross(hand).normalize();
    if (palmOut.y > 0) palmOut.negate();
    const [hip, knee, ankle] = [at("upperleg01"), at("lowerleg01"), at("foot")];
    return { shoulder, elbow, wrist, upperArm, foreArm, flex, hand, palmOut, palm: knuckle.clone().addScaledVector(palmOut, 0.25), hip, knee, ankle, thigh: knee.clone().sub(hip), shin: ankle.clone().sub(knee) };
  }

  /** With `brief`, only finds the shoulders and hips. */
  solve(pose: Pose, brief = false): Solved {
    const pos: Solved["pos"] = {};
    const rot: Solved["rot"] = {};
    const put = (name: string) => {
      const bone = this.byName.get(name)!;
      if (bone.parent) pos[name] = bone.offset.clone().applyQuaternion(rot[bone.parent]!).add(pos[bone.parent]!);
    };
    this.torso(pose, pos, rot, put);
    const out = { pos, rot, palm: {}, sole: {}, shoulder: {}, hip: {} } as Solved;
    for (const side of ["L", "R"] as const) {
      this.arm(pose, side, out, put, brief);
      this.leg(pose, side, out, put, brief);
    }
    if (!brief) for (const bone of this.bones) if (!pos[bone.name]) { put(bone.name); rot[bone.name] = rot[bone.parent!]!.clone(); }
    out.chest = (point) => pos.spine01!.clone().add(v(point).sub(this.head("spine01")).applyQuaternion(rot.spine01!));
    return out;
  }

  private torso(pose: Pose, pos: Solved["pos"], rot: Solved["rot"], put: (name: string) => void) {
    const lean = pose.rot ? pitch(pose.rot[0]).premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), pose.rot[1] * RAD)).premultiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), pose.rot[2] * RAD)) : pitch(pose.th ?? 0);
    const spine = { root: 0, spine05: 0.2, spine04: 0.4, spine03: 0.65, spine02: 0.85, spine01: 1, neck01: 1, neck02: 1, neck03: 1, head: 1 };
    const nod: Record<string, number> = { neck01: 0.3, neck02: 0.6, neck03: 0.85, head: 1 };
    for (const [name, share] of Object.entries(spine)) rot[name] = lean.clone().multiply(pitch((pose.sp ?? 0) * share + (nod[name] ?? 0) * (pose.nk ?? 0)));
    const base = v(pose.p ?? [0, 0, 0]);
    const place = () => {
      pos.root = base.clone().add(this.head("root").clone().sub(new Vector3(0, 1.26, -0.02)).applyQuaternion(rot.root!));
      for (const name of Object.keys(spine).slice(1)) put(name);
    };
    place();
    if (!pose.sh) return;
    const shoulders = pos.spine01!.clone().add(new Vector3(0, 5.83, 0.22).sub(this.head("spine01")).applyQuaternion(rot.spine01!));
    base.add(new Vector3(-shoulders.x, pose.sh[0] - shoulders.y, pose.sh[1] - shoulders.z));
    place();
  }

  private arm(pose: Pose, side: Side, { pos, rot, palm, shoulder }: Solved, put: (name: string) => void, brief: boolean) {
    const limb = this.rest[side];
    const n = (name: string) => `${name}.${side}`;
    const pick = (name: "H" | "E" | "pn" | "fd", other?: P3) => (side === "L" ? (pose[name] ?? other) : (pose[`${name}R`] ?? (pose[name] ? mirror(pose[name]) : other && mirror(other))));
    const chest = rot.spine01!;
    const target = v(pick("H", [2.9, 9, 0.4])!);
    put(n("clavicle")); rot[n("clavicle")] = chest.clone();
    put(n("shoulder01")); rot[n("shoulder01")] = chest.clone();
    put(n("upperarm01"));
    // The shoulder blade follows the arm, more the higher it goes.
    const reach = target.clone().sub(pos[n("upperarm01")]!).applyQuaternion(chest.clone().invert()).normalize();
    const follow = new Quaternion().setFromUnitVectors(limb.upperArm.clone().normalize(), reach);
    const lift = Math.max(0, Math.min(1, (reach.y + 0.75) / 1.6));
    rot[n("clavicle")] = chest.clone().multiply(between(follow, 0.06 + 0.14 * lift)); put(n("shoulder01"));
    rot[n("shoulder01")] = chest.clone().multiply(between(follow, 0.12 + 0.28 * lift)); put(n("upperarm01"));
    const start = pos[n("upperarm01")]!;
    shoulder[side] = start.clone();
    if (brief) return;
    const [l1, l2] = [limb.upperArm.length(), limb.foreArm.length()];
    const { joint, end, pole } = bend(start, target, l1, l2, v(pick("E", [0.3, 0, -1])!));
    const inward = pole.clone().negate();
    const upper = turn(limb.upperArm, limb.flex, joint.clone().sub(start), inward);
    rot[n("upperarm01")] = rot[n("shoulder01")]!.clone().slerp(upper, 0.72); rot[n("upperarm02")] = upper;
    pos[n("upperarm02")] = start.clone().lerp(joint, this.head(n("upperarm02")).distanceTo(limb.shoulder) / l1);
    const along = end.clone().sub(joint);
    const fore = turn(limb.foreArm, limb.flex, along, inward);
    const fingers = pick("fd");
    const hand = turn(limb.hand, limb.palmOut, fingers ? v(fingers) : along, v(pick("pn", [-1, 0, 0])!));
    // Turning the palm twists the forearm gradually, as the two bones there do.
    const relative = fore.clone().invert().multiply(hand);
    const axis = limb.foreArm.clone().normalize();
    const amount = axis.x * relative.x + axis.y * relative.y + axis.z * relative.z;
    const twist = new Quaternion(axis.x * amount, axis.y * amount, axis.z * amount, relative.w).normalize();
    pos[n("lowerarm01")] = joint; rot[n("lowerarm01")] = fore.clone().multiply(between(twist, 0.25));
    pos[n("lowerarm02")] = joint.clone().lerp(end, 0.5); rot[n("lowerarm02")] = fore.clone().multiply(between(twist, 0.75));
    pos[n("wrist")] = end; rot[n("wrist")] = hand;
    const open = (side === "R" ? pose.openR : undefined) ?? pose.open ?? 0;
    const curl = limb.hand.clone().normalize().cross(limb.palmOut).normalize();
    for (const { name, parent, full } of this.fingers[side]) {
      put(name);
      rot[name] = full ? new Quaternion().setFromAxisAngle(curl, full * (1 - open) * RAD).premultiply(rot[parent]!) : rot[parent]!;
    }
    palm[side] = end.clone().add(limb.palm.clone().sub(limb.wrist).applyQuaternion(hand));
  }

  private leg(pose: Pose, side: Side, { pos, rot, sole, hip }: Solved, put: (name: string) => void, brief: boolean) {
    const limb = this.rest[side];
    const n = (name: string) => `${name}.${side}`;
    const pick = (name: "F" | "K") => (side === "L" ? pose[name] : (pose[`${name}R`] ?? (pose[name] && mirror(pose[name]))));
    const ahead = new Vector3(0, 0, 1);
    put(n("pelvis")); rot[n("pelvis")] = rot.root!.clone(); put(n("upperleg01"));
    const start = pos[n("upperleg01")]!;
    hip[side] = start.clone();
    if (brief) return;
    const knee = pick("K");
    const { joint, end, pole } = bend(start, v(pick("F") ?? (side === "L" ? [1.3, 0.65, 0] : [-1.3, 0.65, 0])), limb.thigh.length(), limb.shin.length(), knee ? v(knee) : ahead.clone().applyQuaternion(rot.root!));
    const thigh = turn(limb.thigh, ahead, joint.clone().sub(start), pole);
    rot[n("upperleg01")] = rot.root!.clone().slerp(thigh, 0.78); rot[n("upperleg02")] = thigh;
    pos[n("upperleg02")] = start.clone().add(this.head(n("upperleg02")).clone().sub(limb.hip).applyQuaternion(thigh));
    const shin = turn(limb.shin, ahead, end.clone().sub(joint), pole);
    pos[n("lowerleg01")] = joint; rot[n("lowerleg01")] = shin;
    put(n("lowerleg02")); rot[n("lowerleg02")] = shin;
    const own = side === "R" ? pose.fpR : undefined;
    const foot = own ?? pose.fp;
    const out = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (side === "L" ? 1 : -1) * (pose.ft ?? 0) * RAD);
    const toes = (side === "R" ? pose.tpR : undefined) ?? own ?? pose.tp ?? foot;
    pos[n("foot")] = end; rot[n("foot")] = foot === undefined ? shin.clone() : pitch(foot).premultiply(out);
    const toe = toes === undefined ? rot[n("foot")]! : pitch(toes).premultiply(out);
    for (const name of this.toes[side]) { put(name); rot[name] = toe; }
    sole[side] = end.clone().add(new Vector3(0, -0.55, 0.9).applyQuaternion(rot[n("foot")]!));
  }

  /** A pose part way between two others. Hands and feet swing around the shoulder and hip instead of cutting straight through the body. */
  tween([a, b]: [Pose, Pose], ends: [Solved, Solved], t: number): Pose {
    if (t <= 0) return a;
    if (t >= 1) return b;
    const out: Record<string, unknown> = {};
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Pose>) {
      const [x, y] = [a[name] ?? b[name], b[name] ?? a[name]];
      out[name] = typeof x === "number" ? mixNumber(x, y as number, t) : (x as number[]).map((value, i) => mixNumber(value, (y as number[])[i]!, t));
    }
    const pose = out as Pose;
    const middle = this.solve(pose, true);
    for (const [name, base, joint, side] of [["H", "H", "shoulder", "L"], ["HR", "H", "shoulder", "R"], ["F", "F", "hip", "L"], ["FR", "F", "hip", "R"]] as const) {
      const of = (one: Pose) => one[name] ?? (side === "R" && one[base] ? mirror(one[base]) : undefined);
      const [x, y] = [of(a), of(b)];
      if (!x || !y || v(x).distanceTo(v(y)) < 0.4) continue;
      const from = v(x).sub(ends[0][joint][side]);
      const to = v(y).sub(ends[1][joint][side]);
      const length = mixNumber(from.length(), to.length(), t);
      const swing = from.normalize().applyQuaternion(between(new Quaternion().setFromUnitVectors(from.clone(), to.normalize()), t)).multiplyScalar(length).add(middle[joint][side]);
      if (base === "F" && Math.abs(x[1] - y[1]) < 0.4) swing.y = mixNumber(x[1], y[1], t);
      pose[name] = swing.toArray();
    }
    return pose;
  }
}
