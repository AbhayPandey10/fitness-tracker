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
  H?: P3; HR?: P3;
  /** What the hands hold, instead of where the wrists are: the middle of the grip goes exactly here. */
  G?: P3; GR?: P3;
  /** Half the thickness of what is held, if it isn't a bar or handle (0.14). The fingers and thumb close to fit it. */
  thick?: number;
  /** Which way the held thing runs, such as [1, 0, 0] for a bar. The hands turn square to it, and `pn` only says which side the palm is on. A right hand with its own `HR` ignores the left one's. */
  ax?: P3; axR?: P3;
  E?: P3; ER?: P3; pn?: P3; pnR?: P3; fd?: P3; fdR?: P3; open?: number; openR?: number;
  /** 1 presses the hand level with a flat surface, thumb included. For open hands on the floor or a wall. */
  flat?: number; flatR?: number;
  /** Set between two poses, for hands placed by their wrists that keep their grip: roughly where it is, which the shoulder follows. Not for movements to use. */
  aim?: P3; aimR?: P3;
  /** Feet: where, knee direction, pitch of the foot and of the toes. */
  F?: P3; FR?: P3;
  /** Where the ball of the foot is, instead of the ankle, so a heel can lift without the toes sliding. Needs `fp`. */
  B?: P3; BR?: P3;
  K?: P3; KR?: P3; fp?: number; fpR?: number; tp?: number; tpR?: number;
  /** Degrees the toes point outwards, for feet that have a pitch. */
  ft?: number;
};
/** How hands and feet travel. They swing round the shoulder or hip unless told otherwise. */
export type Paths = {
  /** `straight` for presses and rows, `hinge` when mostly one joint moves, such as curls and raises. */
  hands?: Path; feet?: Path;
  /** How high a foot lifts while it moves from one place to another. */
  step?: number;
  /** Lets a stepping right foot land early, such as 0.55 of the way, so it stands before it takes the weight. Not with `feet: "hinge"`. */
  lead?: number;
  /** How far the hands curve out from their way halfway, such as a bar passing in front of the face. Mirrored to the right. */
  bow?: P3;
};
type Path = "swing" | "straight" | "hinge";
export type BoneData = { name: string; parent: string | null; head: number[]; tail: number[] };
type Bone = { name: string; parent: string | null; head: Vector3; tail: Vector3; offset: Vector3 };
type Side = "L" | "R";
/** One arm or leg at one end of a movement. */
type Bent = { upper: Vector3; lower: Vector3; axis: Vector3; bent: number };
type Limb = Record<"shoulder" | "elbow" | "wrist" | "upperArm" | "foreArm" | "flex" | "hand" | "palmOut" | "palm" | "ahead" | "ball" | "hip" | "knee" | "ankle" | "thigh" | "shin", Vector3>;
export type Solved = { pos: Record<string, Vector3>; rot: Record<string, Quaternion>; palm: Record<Side, Vector3>; sole: Record<Side, Vector3>; shoulder: Record<Side, Vector3>; hip: Record<Side, Vector3>;
  /** Middle of what a closed hand holds, and its directions: x along the held thing, y along the fingers, z out of the palm. */
  grip: Record<Side, Vector3>; hold: Record<Side, Quaternion>;
  /** The ball of each foot. */
  ball: Record<Side, Vector3>;
  /** Which way each elbow and knee points. */
  elbow: Record<Side, Vector3>; knee: Record<Side, Vector3>;
  /** Where a point of the resting model is now, if it moves with this bone. */
  on: (bone: string, point: P3) => Vector3;
};

const v = (a: readonly number[]) => new Vector3(a[0], a[1], a[2]);
const RAD = Math.PI / 180;
const pitch = (degrees: number) => new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), degrees * RAD);
const between = (a: Quaternion, amount: number) => new Quaternion().slerp(a, amount);
const mirror = (a: P3): P3 => [-a[0], a[1], a[2]];
const mixNumber = (a: number, b: number, t: number) => a + (b - a) * t;

/** Directions far apart turn evenly. Mixing them could pass through nothing. */
function mixWay(a: Vector3, b: Vector3, t: number) {
  const [from, to] = [a.clone().normalize(), b.clone().normalize()];
  return from.dot(to) > 0.5 ? a.clone().lerp(b, t) : from.clone().applyQuaternion(between(new Quaternion().setFromUnitVectors(from, to), t));
}
const WAYS = new Set<keyof Pose>(["E", "ER", "pn", "pnR", "fd", "fdR", "ax", "axR", "K", "KR"]);
/** A right hand with its own wrist doesn't copy the left grip, and so on. */
const INSTEAD: Partial<Record<keyof Pose, keyof Pose>> = { GR: "HR", HR: "GR", BR: "FR", FR: "BR" };
/** What the right side does: its own value, or the left one mirrored. */
function read(pose: Pose, name: keyof Pose): number | P3 | undefined {
  const own = pose[name] as number | P3 | undefined;
  if (own !== undefined || !name.endsWith("R")) return own;
  // A right hand placed on its own doesn't hold what the left one holds, so it doesn't turn to suit it.
  if (name === "axR" && pose.HR !== undefined) return undefined;
  const instead = INSTEAD[name];
  if (instead && pose[instead] !== undefined) return undefined;
  if (name === "tpR" && pose.fpR !== undefined) return pose.fpR;
  const left = pose[name.slice(0, -1) as keyof Pose] as number | P3 | undefined;
  return Array.isArray(left) ? mirror(left) : left;
}

function basis(along: Vector3, front: Vector3) {
  const d = along.clone().normalize();
  const f = front.clone().addScaledVector(d, -front.dot(d)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(d, f, d.clone().cross(f)));
}
const turn = (d0: Vector3, f0: Vector3, d: Vector3, f: Vector3) => basis(d, f).multiply(basis(d0, f0).invert());

const square = (way: Vector3, to: Vector3) => way.clone().addScaledVector(to, -way.dot(to)).normalize();

/** Places the middle joint of an arm or leg so both parts keep their length. */
function bend(from: Vector3, target: Vector3, l1: number, l2: number, towards: Vector3) {
  const d = target.clone().sub(from);
  const length = Math.min(d.length(), (l1 + l2) * 0.9985);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + length * length) / (2 * length);
  const pole = towards.clone().addScaledVector(d, -towards.dot(d)).normalize();
  return { joint: from.clone().addScaledVector(d, x).addScaledVector(pole, Math.sqrt(Math.max(0, l1 * l1 - x * x))), end: from.clone().addScaledVector(d, length), pole };
}

/** Where a held thing sits: along the fingers from the knuckles, and how thick the palm and the fingers are around the bones. */
const HOLD = { along: -0.12, palm: 0.2, finger: 0.12, thumb: 0.11 };
const THICK = 0.14;

/** The mirror image of a solved pose: left becomes right. */
export function flip(solved: Solved): Solved {
  const other = (name: string) => name.replace(/[LR]$/, (side) => (side === "L" ? "R" : "L"));
  const points = <T extends Record<string, Vector3>>(all: T) => Object.fromEntries(Object.entries(all).map(([name, { x, y, z }]) => [other(name), new Vector3(-x, y, z)])) as T;
  const turns = <T extends Record<string, Quaternion>>(all: T) => Object.fromEntries(Object.entries(all).map(([name, { x, y, z, w }]) => [other(name), new Quaternion(x, -y, -z, w)])) as T;
  const { pos, rot, palm, sole, shoulder, hip, grip, hold, ball, elbow, knee, on } = solved;
  return {
    pos: points(pos), rot: turns(rot), palm: points(palm), sole: points(sole), shoulder: points(shoulder), hip: points(hip), grip: points(grip), hold: turns(hold), ball: points(ball), elbow: points(elbow), knee: points(knee),
    on: (bone, [x, y, z]) => { const at = on(other(bone), [-x, y, z]); return at.setX(-at.x); },
  };
}

export class Rig {
  readonly bones: Bone[];
  private readonly byName = new Map<string, Bone>();
  private readonly rest: Record<Side, Limb>;

  /** The finger bones, and how far each bends in a full grip. */
  private readonly fingers: Record<Side, { name: string; parent: string; full: number }[]>;
  private readonly toes: Record<Side, string[]>;

  constructor(data: BoneData[]) {
    this.bones = data.map(({ name, parent, head, tail }) => ({ name, parent, head: v(head), tail: v(tail), offset: new Vector3() }));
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
    // A held bar lies along the knuckles, which slant a little across the hand.
    const ahead = square(hand, square(at("finger5-1").clone().sub(at("finger2-1")), palmOut));
    const [hip, knee, ankle] = [at("upperleg01"), at("lowerleg01"), at("foot")];
    return { shoulder, elbow, wrist, upperArm, foreArm, flex, hand, palmOut, ahead, ball: at("toe2-1").clone().sub(ankle), palm: knuckle.clone().addScaledVector(palmOut, 0.25), hip, knee, ankle, thigh: knee.clone().sub(hip), shin: ankle.clone().sub(knee) };
  }

  private readonly fists = new Map<string, { middle: Vector3; turns: Map<string, Quaternion> }>();
  /** Closes a hand around something this thick: each part of a finger bends until it touches, and the thumb comes round from the other side. */
  private fist(side: Side, thick: number) {
    const key = `${side}${thick}`;
    const known = this.fists.get(key);
    if (known) return known;
    const { palmOut: z, ahead: y } = this.rest[side];
    const axis = y.clone().cross(z).normalize();
    const knuckle = this.head(`finger3-1.${side}`);
    const flat = (at: Vector3) => [at.dot(y), at.dot(z)] as const;
    const middle = [HOLD.along, HOLD.palm + thick] as const;
    const turns = new Map<string, Quaternion>();
    // The thumb closes beside the first finger, not out along the bar.
    const beside = Math.sign(this.head(`finger2-1.${side}`).clone().sub(this.head(`finger5-1.${side}`)).dot(axis));
    for (const finger of [1, 2, 3, 4, 5]) {
      const way = finger === 1 ? 1 : -1;
      const round = thick + (finger === 1 ? HOLD.thumb : HOLD.finger);
      let before = 0;
      let [atY, atZ] = flat(this.head(`finger${finger}-1.${side}`).clone().sub(knuckle));
      for (const part of [1, 2, 3]) {
        const name = `finger${finger}-${part}.${side}`;
        const rest = this.byName.get(name)!.tail.clone().sub(this.head(name));
        const [alongY, alongZ] = flat(rest);
        const [toY, toZ] = [middle[0] - atY, middle[1] - atZ];
        const far = Math.hypot(toY, toZ);
        const angle = Math.atan2(toZ, toY) + way * Math.asin(Math.min(1, round / far));
        let bent = angle - Math.atan2(alongZ, alongY);
        bent = Math.atan2(Math.sin(bent), Math.cos(bent));
        // Fingers bend inwards, each part further than the one before. Only the first may straighten a little.
        if (finger > 1) {
          if (bent < before - 1) bent += 2 * Math.PI;
          bent = Math.min(part === 1 ? bent : Math.max(bent, before), before + 100 * RAD);
        }
        before = bent;
        const now = Math.atan2(alongZ, alongY) + bent;
        const across = finger === 1 ? beside * [0.18, 0.1, 0][part - 1]! : rest.dot(axis) * 0.4;
        const long = Math.sqrt(rest.lengthSq() - across * across);
        const way3 = axis.clone().multiplyScalar(across).addScaledVector(y, Math.cos(now) * long).addScaledVector(z, Math.sin(now) * long);
        const round3 = new Quaternion().setFromAxisAngle(axis, bent);
        turns.set(name, new Quaternion().setFromUnitVectors(rest.normalize().applyQuaternion(round3), way3.normalize()).multiply(round3));
        atY += Math.cos(now) * long;
        atZ += Math.sin(now) * long;
      }
    }
    const made = { middle: knuckle.clone().addScaledVector(y, middle[0]).addScaledVector(z, middle[1]), turns };
    this.fists.set(key, made);
    return made;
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
    const out = { pos, rot, palm: {}, sole: {}, shoulder: {}, hip: {}, grip: {}, hold: {}, ball: {}, elbow: {}, knee: {} } as unknown as Solved;
    for (const side of ["L", "R"] as const) {
      this.arm(pose, side, out, put, brief);
      this.leg(pose, side, out, put, brief);
    }
    if (!brief) for (const bone of this.bones) if (!pos[bone.name]) { put(bone.name); rot[bone.name] = rot[bone.parent!]!.clone(); }
    out.on = (bone, point) => pos[bone]!.clone().add(v(point).sub(this.head(bone)).applyQuaternion(rot[bone]!));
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

  private arm(pose: Pose, side: Side, { pos, rot, palm, shoulder, grip, hold, elbow }: Solved, put: (name: string) => void, brief: boolean) {
    const limb = this.rest[side];
    const n = (name: string) => `${name}.${side}`;
    const pick = (name: "H" | "G" | "E" | "pn" | "fd" | "ax", other?: P3) => ((side === "L" ? pose[name] : (read(pose, `${name}R`) as P3 | undefined)) ?? (other && (side === "L" ? other : mirror(other))));
    const chest = rot.spine01!;
    const held = pick("G");
    const aim = side === "L" ? pose.aim : pose.aimR;
    const target = v(held ?? pick("H", [2.9, 9, 0.4])!);
    put(n("clavicle")); rot[n("clavicle")] = chest.clone();
    put(n("shoulder01")); rot[n("shoulder01")] = chest.clone();
    put(n("upperarm01"));
    // The shoulder blade follows the arm, more the higher it goes.
    const reach = (aim ? v(aim) : target.clone()).sub(pos[n("upperarm01")]!).applyQuaternion(chest.clone().invert()).normalize();
    const follow = new Quaternion().setFromUnitVectors(limb.upperArm.clone().normalize(), reach);
    const lift = Math.max(0, Math.min(1, (reach.y + 0.75) / 1.6));
    rot[n("clavicle")] = chest.clone().multiply(between(follow, 0.06 + 0.14 * lift)); put(n("shoulder01"));
    rot[n("shoulder01")] = chest.clone().multiply(between(follow, 0.12 + 0.28 * lift)); put(n("upperarm01"));
    const start = pos[n("upperarm01")]!;
    shoulder[side] = start.clone();
    if (brief) return;
    const [l1, l2] = [limb.upperArm.length(), limb.foreArm.length()];
    const towards = v(pick("E", [0.3, 0, -1])!);
    const [fingers, across, facing] = [pick("fd"), pick("ax"), v(pick("pn", [-1, 0, 0])!)];
    /** How the hand turns at the end of a forearm. */
    const handAt = (along: Vector3) => {
      const way = fingers ? v(fingers) : along;
      if (!across) return turn(limb.hand, limb.palmOut, way, facing);
      const bar = v(across).normalize();
      const point = square(way, bar);
      const out = bar.cross(point);
      return turn(limb.ahead, limb.palmOut, point, out.dot(facing) < 0 ? out.negate() : out);
    };
    const shut = !!held || !!aim;
    const fist = this.fist(side, pose.thick ?? THICK);
    const toGrip = (hand: Quaternion) => fist.middle.clone().sub(limb.wrist).applyQuaternion(hand);
    let arm = bend(start, target, l1, l2, towards);
    // The wrist depends on how the hand turns, and the hand on the wrist, so close in on both.
    if (held) {
      const wrist = arm.end.clone();
      let [step, last] = [1, Infinity];
      for (let i = 0; i < 40; i++) {
        const next = target.clone().sub(toGrip(handAt(arm.end.clone().sub(arm.joint))));
        const off = next.distanceTo(wrist);
        // When it swings back and forth, take smaller steps.
        if (off > last * 0.6) step = Math.max(0.15, step * 0.7);
        last = off;
        arm = bend(start, wrist.lerp(next, step), l1, l2, towards);
        if (off < 0.001) break;
      }
    }
    const { joint, end, pole } = arm;
    elbow[side] = pole;
    const inward = pole.clone().negate();
    const upper = turn(limb.upperArm, limb.flex, joint.clone().sub(start), inward);
    const blade = rot[n("shoulder01")]!;
    const rel = blade.clone().invert().multiply(upper);
    if (rel.w < 0) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    const long = limb.upperArm.clone().normalize();
    const spin = ((2 * Math.atan2(rel.x * long.x + rel.y * long.y + rel.z * long.z, rel.w)) / RAD) * (side === "L" ? 1 : -1);
    // With the elbows overhead the twist passes half a turn. Keep going the same way instead of snapping round. Nothing else turns the arm past 122.
    if (spin > 128) rel.set(-rel.x, -rel.y, -rel.z, -rel.w);
    const angle = 2 * Math.acos(Math.max(-1, Math.min(1, rel.w)));
    rot[n("upperarm01")] = blade.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(rel.x, rel.y, rel.z).normalize(), angle * 0.72));
    rot[n("upperarm02")] = upper;
    pos[n("upperarm02")] = start.clone().lerp(joint, this.head(n("upperarm02")).distanceTo(limb.shoulder) / l1);
    const along = end.clone().sub(joint);
    const fore = turn(limb.foreArm, limb.flex, along, inward);
    const hand = handAt(along);
    // Turning the palm twists the forearm gradually, as the two bones there do.
    const relative = fore.clone().invert().multiply(hand);
    const axis = limb.foreArm.clone().normalize();
    const amount = axis.x * relative.x + axis.y * relative.y + axis.z * relative.z;
    const twist = new Quaternion(axis.x * amount, axis.y * amount, axis.z * amount, relative.w).normalize();
    pos[n("lowerarm01")] = joint; rot[n("lowerarm01")] = fore.clone().multiply(between(twist, 0.25));
    pos[n("lowerarm02")] = joint.clone().lerp(end, 0.5); rot[n("lowerarm02")] = fore.clone().multiply(between(twist, 0.75));
    pos[n("wrist")] = end; rot[n("wrist")] = hand;
    const open = (side === "R" ? pose.openR : undefined) ?? pose.open ?? 0;
    const flat = shut ? 0 : ((read(pose, side === "R" ? "flatR" : "flat") as number | undefined) ?? 0);
    const out = limb.palmOut.clone().applyQuaternion(hand);
    const curl = limb.hand.clone().normalize().cross(limb.palmOut).normalize();
    for (const { name, parent, full } of this.fingers[side]) {
      put(name);
      const closed = shut ? fist.turns.get(name) : undefined;
      rot[name] = closed !== undefined ? between(closed, 1 - Math.max(0, open)).premultiply(hand) : full ? new Quaternion().setFromAxisAngle(curl, full * (1 - open) * RAD).premultiply(rot[parent]!) : rot[parent]!;
      if (flat && name.startsWith("finger")) {
        const way = this.byName.get(name)!.tail.clone().sub(this.head(name));
        const now = way.applyQuaternion(rot[name]);
        const level = square(now, out).multiplyScalar(now.length());
        rot[name] = between(new Quaternion().setFromUnitVectors(now.clone().normalize(), level.normalize()), flat).multiply(rot[name]);
      }
    }
    grip[side] = toGrip(hand).add(end);
    hold[side] = hand.clone().multiply(basis(limb.ahead.clone().cross(limb.palmOut), limb.ahead));
    palm[side] = end.clone().add(limb.palm.clone().sub(limb.wrist).applyQuaternion(hand));
  }

  private ankle(pose: Pose, side: Side) {
    const pick = (name: "F" | "B") => (side === "L" ? pose[name] : (read(pose, `${name}R`) as P3 | undefined));
    const planted = pick("B");
    if (!planted) return v(pick("F") ?? (side === "L" ? [1.3, 0.65, 0] : [-1.3, 0.65, 0]));
    const out = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (side === "L" ? 1 : -1) * (pose.ft ?? 0) * RAD);
    return v(planted).sub(this.rest[side].ball.clone().applyQuaternion(pitch((side === "R" ? pose.fpR : undefined) ?? pose.fp ?? 0).premultiply(out)));
  }

  /** Moves the hips round planted feet, so legs that are straight at both ends stay straight instead of buckling on the way. */
  private pivot(pose: Pose, poses: [Pose, Pose], ends: readonly [Solved, Solved], t: number) {
    if (!pose.p || !poses.every(({ p }) => p)) return;
    const legs = (["L", "R"] as const).filter((side) => {
      const [a, b] = poses.map((one) => { const ball = read(one, side === "L" ? "B" : "BR"); return v((ball ?? read(one, side === "L" ? "F" : "FR") ?? [1, 0, 0]) as P3); }) as [Vector3, Vector3];
      return a.distanceTo(b) < 0.001 && ends.every(({ pos }) => {
        const [hip, knee, foot] = ["upperleg01", "lowerleg01", "foot"].map((name) => pos[`${name}.${side}`]!) as [Vector3, Vector3, Vector3];
        return knee.clone().sub(hip).angleTo(foot.clone().sub(knee)) < 40 * RAD;
      });
    });
    if (!legs.length) return;
    const hips = this.solve(pose, true).hip;
    const move = new Vector3();
    for (let i = 0; i < 2; i++) {
      const step = new Vector3();
      for (const side of legs) {
        const [first, last] = ends.map(({ hip, pos }) => hip[side].distanceTo(pos[`foot.${side}`]!)) as [number, number];
        const way = hips[side].clone().add(move).sub(this.ankle(pose, side));
        step.add(way.setLength(mixNumber(first, last, t) - way.length()));
      }
      move.addScaledVector(step, 1 / legs.length);
    }
    pose.p = v(pose.p).add(move).toArray();
  }

  private leg(pose: Pose, side: Side, { pos, rot, sole, hip, ball, knee: knees }: Solved, put: (name: string) => void, brief: boolean) {
    const limb = this.rest[side];
    const n = (name: string) => `${name}.${side}`;
    const pick = (name: "K") => (side === "L" ? pose[name] : (read(pose, `${name}R`) as P3 | undefined));
    const ahead = new Vector3(0, 0, 1);
    put(n("pelvis")); rot[n("pelvis")] = rot.root!.clone(); put(n("upperleg01"));
    const start = pos[n("upperleg01")]!;
    hip[side] = start.clone();
    if (brief) return;
    const knee = pick("K");
    const own = side === "R" ? pose.fpR : undefined;
    const foot = own ?? pose.fp;
    const out = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (side === "L" ? 1 : -1) * (pose.ft ?? 0) * RAD);
    const ankle = this.ankle(pose, side);
    const { joint, end, pole } = bend(start, ankle, limb.thigh.length(), limb.shin.length(), knee ? v(knee) : ahead.clone().applyQuaternion(rot.root!));
    knees[side] = pole;
    const thigh = turn(limb.thigh, ahead, joint.clone().sub(start), pole);
    rot[n("upperleg01")] = rot.root!.clone().slerp(thigh, 0.78); rot[n("upperleg02")] = thigh;
    pos[n("upperleg02")] = start.clone().add(this.head(n("upperleg02")).clone().sub(limb.hip).applyQuaternion(thigh));
    const shin = turn(limb.shin, ahead, end.clone().sub(joint), pole);
    pos[n("lowerleg01")] = joint; rot[n("lowerleg01")] = shin;
    put(n("lowerleg02")); rot[n("lowerleg02")] = shin;
    const toes = (side === "R" ? pose.tpR : undefined) ?? own ?? pose.tp ?? foot;
    pos[n("foot")] = end; rot[n("foot")] = foot === undefined ? shin.clone() : pitch(foot).premultiply(out);
    const toe = toes === undefined ? rot[n("foot")]! : pitch(toes).premultiply(out);
    for (const name of this.toes[side]) { put(name); rot[name] = toe; }
    ball[side] = limb.ball.clone().applyQuaternion(rot[n("foot")]!).add(end);
    sole[side] = end.clone().add(new Vector3(0, -0.55, 0.9).applyQuaternion(rot[n("foot")]!));
  }

  /** A pose part way between two others. Hands and feet swing around the shoulder and hip instead of cutting straight through the body. */
  tween([a, b]: readonly [Pose, Pose], ends: readonly [Solved, Solved], t: number, paths: Paths = {}): Pose {
    if (t <= 0 || a === b) return a;
    if (t >= 1) return b;
    const out: Record<string, unknown> = {};
    for (const name of new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof Pose>) {
      const [x, y] = [read(a, name) ?? read(b, name)!, read(b, name) ?? read(a, name)!];
      out[name] = typeof x === "number" ? mixNumber(x, y as number, t) : WAYS.has(name) ? mixWay(v(x), v(y as P3), t).toArray() : x.map((value, i) => mixNumber(value, (y as P3)[i]!, t));
    }
    // The hands are placed one by one below, which must not cut the right one off from what both hold.
    const [x, y] = [read(a, "axR") ?? read(b, "axR"), read(b, "axR") ?? read(a, "axR")] as [P3?, P3?];
    if (x && y && !out.axR) out.axR = mixWay(v(x), v(y), t).toArray();
    const pose = out as Pose;
    let land = t;
    if (paths.lead) {
      const early = Math.min(1, t / paths.lead);
      land = early * early * (3 - 2 * early);
      for (const name of ["fpR", "tpR"] as const) {
        const [from, to] = [read(a, name) ?? a[name === "fpR" ? "fp" : "tp"], read(b, name) ?? b[name === "fpR" ? "fp" : "tp"]] as [number?, number?];
        if (from !== undefined && to !== undefined) pose[name] = mixNumber(from, to, land);
      }
    }
    this.pivot(pose, [a, b], ends, t);
    const middle = this.solve(pose, true);
    if (paths.hands === "hinge") for (const side of ["L", "R"] as const) this.hinge(pose, [a, b], ends, middle, side, t, "arm");
    if (paths.feet === "hinge") for (const side of ["L", "R"] as const) this.hinge(pose, [a, b], ends, middle, side, t, "leg");
    for (const [name, joint, side] of [["H", "shoulder", "L"], ["HR", "shoulder", "R"], ["G", "shoulder", "L"], ["GR", "shoulder", "R"], ["F", "hip", "L"], ["FR", "hip", "R"], ["B", "hip", "L"], ["BR", "hip", "R"]] as const) {
      const [x, y] = [read(a, name), read(b, name)] as [P3?, P3?];
      const path = joint === "hip" ? paths.feet : paths.hands;
      if (!x || !y || path === "hinge" || v(x).distanceTo(v(y)) < 0.4) continue;
      const now = side === "R" && joint === "hip" ? land : t;
      const curve = v(joint === "hip" ? [0, paths.step ?? 0, 0] : paths.bow ?? [0, 0, 0]).multiplyScalar(Math.sin(Math.PI * now));
      if (side === "R") curve.x *= -1;
      if (path === "straight") { pose[name] = v(x).lerp(v(y), now).add(curve).toArray(); continue; }
      const from = v(x).sub(ends[0][joint][side]);
      const to = v(y).sub(ends[1][joint][side]);
      const length = mixNumber(from.length(), to.length(), now);
      const swing = from.normalize().applyQuaternion(between(new Quaternion().setFromUnitVectors(from.clone(), to.normalize()), now)).multiplyScalar(length).add(middle[joint][side]);
      if (joint === "hip" && Math.abs(x[1] - y[1]) < 0.4) swing.y = mixNumber(x[1], y[1], now);
      pose[name] = swing.add(curve).toArray();
    }
    return pose;
  }

  /** Turns both parts of an arm or leg evenly from one pose to the other. If only the elbow or knee bends, the other part stays still. */
  private hinge(pose: Pose, poses: [Pose, Pose], ends: readonly [Solved, Solved], middle: Solved, side: Side, t: number, limb: "arm" | "leg") {
    const [first, second, last, joint, way] = limb === "arm" ? (["upperarm01", "lowerarm01", "wrist", "shoulder", "elbow"] as const) : (["upperleg01", "lowerleg01", "foot", "hip", "knee"] as const);
    const parts = ends.map((end) => {
      const [from, mid, to] = [first, second, last].map((name) => end.pos[`${name}.${side}`]!) as [Vector3, Vector3, Vector3];
      const [upper, lower] = [mid.clone().sub(from), to.clone().sub(mid)];
      return { upper, lower, bent: upper.angleTo(lower), axis: to.clone().sub(from).normalize().cross(end[way][side]).normalize() };
    }) as [Bent, Bent];
    const upper = mixWay(parts[0].upper, parts[1].upper, t).normalize();
    const axis = square(mixWay(parts[0].axis, parts[1].axis, t), upper);
    // The elbow or knee opens evenly, always around the same hinge, so the forearm can't swing out sideways.
    const lower = upper.clone().applyAxisAngle(axis, -mixNumber(parts[0].bent, parts[1].bent, t));
    const reach = upper.multiplyScalar(parts[0].upper.length()).addScaledVector(lower, parts[0].lower.length());
    const pole = axis.clone().cross(reach).normalize();
    const set = (name: string, value: Vector3) => { (pose as Record<string, unknown>)[side === "R" ? `${name}R` : name] = value.toArray(); };
    set(limb === "arm" ? "H" : "F", reach.clone().add(middle[joint][side]));
    set(limb === "arm" ? "E" : "K", pole);
    if (limb === "leg") { delete pose[side === "R" ? "BR" : "B"]; return; }
    // The wrist is placed from here on, but the fingers stay closed.
    // The right hand may share the left one's grip, which goes below, so give it its own first.
    const other = side === "L" ? (read(pose, "GR") as P3 | undefined) : undefined;
    if (other) pose.GR = other;
    const grip = read(pose, side === "R" ? "GR" : "G") as P3 | undefined;
    if (grip) pose[side === "R" ? "aimR" : "aim"] = grip;
    delete pose[side === "R" ? "GR" : "G"];
    // The palm keeps its place on the forearm, or turns evenly along it.
    const frames = [...parts.map((part) => basis(part.lower, part.axis)), basis(lower, axis)] as [Quaternion, Quaternion, Quaternion];
    for (const name of ["pn", "fd"] as const) {
      const [x, y] = poses.map((one) => read(one, side === "R" ? `${name}R` : name)) as [P3?, P3?];
      if (x && y) set(name, mixWay(v(x).applyQuaternion(frames[0].clone().invert()), v(y).applyQuaternion(frames[1].clone().invert()), t).applyQuaternion(frames[2]));
    }
  }
}
