import { existsSync, readFileSync } from "node:fs";
import { Quaternion, Vector3, type BufferGeometry, type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { isLive, LIVE, MODEL_FILES, stillOf } from "@/features/exercises/figure/live";
import { MOVES, type Move } from "@/features/exercises/figure/moves";
import { make, type Thing } from "@/features/exercises/figure/props";
import { flip, Rig, type BoneData, type P3, type Pose, type Solved } from "@/features/exercises/figure/rig";
import { Stage } from "@/features/exercises/figure/stage";
import { effortOf, moment } from "@/features/exercises/figure/timing";
import { parseExercises } from "@/features/exercises/parse";
import { core } from "./allow/core";
import { legs } from "./allow/legs";
import { pull } from "./allow/pull";
import { push } from "./allow/push";
import type { Allowed, Rule } from "./allow/rules";
import { buried, depthIn, loadSkin } from "./skin";

const file = (address: string) => `public${address.split("?")[0]}`;
const rig = new Rig((JSON.parse(readFileSync(file(MODEL_FILES[0]), "utf8")) as { bones: BoneData[] }).bones);
const library = new Set(["upper", "lower"].flatMap((half) => parseExercises(readFileSync(`prisma/data/exercises-${half}.txt`, "utf8"))).map(({ id }) => id));
const SIDES = ["L", "R"] as const;
const LIMBS = [["upperarm01", "lowerarm01"], ["lowerarm01", "wrist"], ["upperleg01", "lowerleg01"], ["lowerleg01", "foot"]] as const;
const standing = rig.solve({ p: [0, 9.32, 0] });
const mirror = ([x, y, z]: P3): P3 => [-x, y, z];
const skin = await loadSkin();
const allowed: Allowed = { ...legs, ...push, ...pull, ...core };
const LIMITS: Record<Rule, number> = { floor: 0.15, travel: 0.15, strand: 0.05, through: 0.35, gap: 0.2, speed: 0.6, trunk: 0.9, wrist: 45, square: 20, joints: 0 };
/** Things that carry the body, so it must touch them. */
const CARRIERS: Thing["kind"][] = ["bench", "chair", "step", "seat", "leg-extension", "leg-curl"];
const degrees = (radians: number) => (radians * 180) / Math.PI;
const OTHER = { H: "GR", G: "HR", F: "BR", B: "FR" } as const;
const target = (pose: Pose, name: "H" | "G" | "F" | "B", side: "L" | "R") => (side === "L" ? pose[name] : (pose[`${name}R`] ?? (pose[OTHER[name]] ? undefined : pose[name] && mirror(pose[name]))));
const far = (a: Vector3, b: P3) => a.distanceTo(new Vector3(...b));

it("knows which exercises have a live figure", () => {
  expect(isLive("bodyweight-squat")).toBe(true);
  expect(isLive("toString")).toBe(false);
  expect(isLive(undefined)).toBe(false);
  for (const id of LIVE) expect(MOVES).toHaveProperty(id);
});

it("only excuses movements that exist, with a reason", () => {
  for (const [id, rules] of Object.entries(allowed)) {
    expect(MOVES).toHaveProperty(id);
    for (const { why } of Object.values(rules)) expect(why.length).toBeGreaterThan(10);
  }
});

// Every movement written, so authors see their mistakes before it goes live.
describe.each(Object.entries(MOVES) as [string, Move][])("%s", (id, move) => {
  const { camera } = move;
  const { tempo, bend } = move.tempo ? move : { tempo: undefined, bend: undefined };
  const [first, second = first] = move.poses;
  const poses: [Pose, Pose] = [first, second];
  const ends: [Solved, Solved] = [rig.solve(first), rig.solve(second)];
  const between = (t: number) => rig.tween(poses, ends, t, move.tempo ? move : undefined);
  const steps = Array.from({ length: 41 }, (_, i) => rig.solve(between(i / 40)));
  const limit = (rule: Rule) => allowed[id]?.[rule]?.limit ?? LIMITS[rule];
  const things = (move.props ?? []).map((thing) => ({ thing, prop: make(thing) }));
  /** Where the skin is at the start, a quarter, half, three quarters and the end, breathing out, normally and in. */
  const breath = (t: number, sp: number) => { const pose = between(t); return sp ? rig.solve({ ...pose, sp: (pose.sp ?? 0) + sp }) : rig.solve(pose); };
  const looks = (move.tempo ? [0, 0.25, 0.5, 0.75, 1] : [0]).flatMap((t) => [0, -0.7, 0.7].map((sp) => { const solved = breath(t, sp); return { at: `${t * 100}%, breath ${sp}`, solved, points: skin.place(solved) }; }));

  it("is in the library, with a still for light and dark once it is live", () => {
    expect(library).toContain(id);
    if (isLive(id)) for (const dark of [false, true]) expect(existsSync(file(stillOf(id, dark))), stillOf(id, dark)).toBe(true);
  });
  it("has sensible timing and a camera above the floor", () => {
    if (tempo) expect(tempo.every((part) => part >= 0) && tempo[0] > 0.3 && tempo[2] > 0.3).toBe(true);
    expect(bend ?? 0).toBeLessThan(170);
    expect(camera[1]).toBeGreaterThanOrEqual(0);
  });
  it("starts and ends exactly in its two poses", () => {
    expect(between(0)).toBe(poses[0]);
    expect(between(1)).toBe(poses[1]);
    for (const [t, end] of [[0.0001, ends[0]], [0.9999, ends[1]]] as const) {
      const near = rig.solve(between(t));
      for (const [name, at] of Object.entries(end.pos)) expect(near.pos[name]!.distanceTo(at), `${name} at ${t}`).toBeLessThan(0.02);
    }
  });
  it("places every bone, and arms and legs keep their length", () => {
    for (const { pos, rot } of steps) {
      for (const { name } of rig.bones) expect([...pos[name]!.toArray(), ...rot[name]!.toArray()].every(Number.isFinite), name).toBe(true);
      for (const side of SIDES) for (const [from, to] of LIMBS) {
        const length = ({ pos: at }: Solved) => at[`${from}.${side}`]!.distanceTo(at[`${to}.${side}`]!);
        expect(length({ pos } as Solved), `${from}.${side}`).toBeCloseTo(length(standing), 4);
      }
    }
  });
  it("reaches for places the hands and feet can get to", () => {
    poses.forEach((pose, i) => {
      const { pos, grip, ball } = ends[i]!;
      expect(!(pose.H && pose.G) && !(pose.F && pose.B), "hands by wrist or grip, feet by ankle or ball, never both").toBe(true);
      if (pose.B) expect(pose.fp, "B needs fp").toBeDefined();
      for (const side of SIDES) for (const [name, at] of [["H", pos[`wrist.${side}`]!], ["G", grip[side]], ["F", pos[`foot.${side}`]!], ["B", ball[side]]] as const) {
        const want = target(pose, name, side);
        if (want) expect(far(at, want), `${name}${side} in pose ${i + 1}`).toBeLessThan(0.05);
      }
    });
  });
  it("bends knees forwards, and elbows the way the pose says", () => {
    const offset = (pos: Solved["pos"], [from, joint, to]: string[]) => {
      const line = new Vector3().subVectors(pos[to!]!, pos[from!]!).normalize();
      const out = new Vector3().subVectors(pos[joint!]!, pos[from!]!);
      return out.addScaledVector(line, -out.dot(line));
    };
    if (allowed[id]?.joints) return;
    steps.forEach(({ pos, rot }, i) => {
      for (const side of SIDES) {
        const knee = offset(pos, ["upperleg01", "lowerleg01", "foot"].map((name) => `${name}.${side}`));
        // The front of the thigh, which turns up as the hip bends. So a deep hinge or a pike counts as well as standing.
        const front = new Vector3().subVectors(pos[`lowerleg01.${side}`]!, pos[`upperleg01.${side}`]!).cross(new Vector3(1, 0, 0).applyQuaternion(rot.root!));
        expect(knee.dot(front), `knee ${side} at step ${i}`).toBeGreaterThan(0);
        const { E, ER } = between(i / 40);
        const way = side === "L" ? E : (ER ?? (E && mirror(E)));
        const elbow = offset(pos, ["upperarm01", "lowerarm01", "wrist"].map((name) => `${name}.${side}`));
        if (way) expect(elbow.dot(new Vector3(...way)), `elbow ${side} at step ${i}`).toBeGreaterThan(0);
      }
    });
  });
  it("points the toes where the pose says, never inwards", () => {
    poses.forEach((pose, i) => {
      expect(pose.ft ?? 0).toBeGreaterThanOrEqual(0);
      // Only a flat foot points along the floor. One foot may be tipped on purpose while the other is flat.
      for (const side of SIDES) if ((side === "R" ? (pose.fpR ?? pose.fp) : pose.fp) === 0) for (const name of ["foot", "toe2-1"]) {
        const ahead = new Vector3(0, 0, 1).applyQuaternion(ends[i]!.rot[`${name}.${side}`]!);
        expect((Math.atan2(side === "L" ? ahead.x : -ahead.x, ahead.z) * 180) / Math.PI, `${name}.${side}`).toBeCloseTo(pose.ft ?? 0, 1);
      }
    });
  });
  it("keeps planted feet still and level", () => {
    for (const side of SIDES) {
      const [a, b] = [target(poses[0], "F", side), target(poses[1], "F", side)];
      if (!a || !b || a.some((value, i) => value !== b[i])) continue;
      for (const { pos } of steps) expect(far(pos[`foot.${side}`]!, a)).toBeLessThan(0.02);
      // Heels or toes may lift on purpose, but only if the two poses differ.
      if (ends[0].rot[`foot.${side}`]!.angleTo(ends[1].rot[`foot.${side}`]!) > 0.001) continue;
      for (const { rot, sole } of steps) {
        expect(sole[side].distanceTo(steps[0]!.sole[side])).toBeLessThan(0.02);
        for (const name of [`foot.${side}`, `toe2-1.${side}`]) expect(rot[name]!.angleTo(steps[0]!.rot[name]!), name).toBeLessThan(0.01);
      }
    }
  });
  it("moves smoothly, and keeps hands and elbows outside the body", () => {
    const [middle, line] = [new Vector3(), new Vector3()];
    steps.forEach(({ pos, rot }, i) => {
      // A bone can snap round while its ends stay put.
      if (i) for (const { name } of rig.bones) expect(degrees(rot[name]!.angleTo(steps[i - 1]!.rot[name]!)), `${name} turns at step ${i}`).toBeLessThan(25);
      for (const side of SIDES) for (const name of [`wrist.${side}`, `lowerarm01.${side}`, `lowerleg01.${side}`]) {
        if (i) expect(pos[name]!.distanceTo(steps[i - 1]!.pos[name]!), `${name} at step ${i}`).toBeLessThan(limit("speed"));
        // The trunk is at least 0.9 thick around the line from hips to neck.
        line.subVectors(pos.neck01!, pos.root!);
        const along = Math.max(0, Math.min(1, middle.subVectors(pos[name]!, pos.root!).dot(line) / line.lengthSq()));
        expect(middle.copy(pos.root!).addScaledVector(line, along).distanceTo(pos[name]!), `${name} at step ${i}`).toBeGreaterThan(limit("trunk"));
      }
    });
  });
  it("keeps the balls of planted feet still", () => {
    for (const side of SIDES) {
      const [a, b] = [target(poses[0], "B", side), target(poses[1], "B", side)];
      if (a && b && !a.some((value, i) => value !== b[i])) for (const { ball } of steps) expect(far(ball[side], a)).toBeLessThan(0.02);
    }
  });
  it("keeps closed hands on what they hold, without folding the wrist", () => {
    for (const side of SIDES) {
      const [a, b] = [target(poses[0], "G", side), target(poses[1], "G", side)];
      if (!a || !b) continue;
      steps.forEach(({ grip, hold, pos }, i) => {
        if (!a.some((value, k) => value !== b[k])) expect(far(grip[side], a), `grip ${side} at step ${i}`).toBeLessThan(0.03);
        const fingers = new Vector3(0, 1, 0).applyQuaternion(hold[side]);
        const fore = new Vector3().subVectors(pos[`wrist.${side}`]!, pos[`lowerarm01.${side}`]!);
        expect(degrees(fingers.angleTo(fore)), `wrist ${side} at step ${i}`).toBeLessThan(limit("wrist"));
        if (i) expect(degrees(hold[side].angleTo(steps[i - 1]!.hold[side])), `turn of hand ${side} at step ${i}`).toBeLessThan(15);
      });
    }
    const bar = move.props?.find((thing) => thing.kind === "barbell" || (thing.kind === "cable" && /bar/.test(thing.end)));
    const hung = move.props?.find((thing) => thing.kind === "pullup-bar");
    if (bar || hung) steps.forEach(({ grip, hold }, i) => {
      const along = hung ? new Vector3(1, 0, 0) : new Vector3().subVectors(grip.L, grip.R).normalize();
      for (const side of SIDES) {
        const off = degrees(new Vector3(1, 0, 0).applyQuaternion(hold[side]).angleTo(along));
        expect(Math.min(off, 180 - off), `hand ${side} square to the bar at step ${i}`).toBeLessThan(limit("square"));
        if (hung?.kind === "pullup-bar") expect(Math.hypot(grip[side].y - (hung.height ?? 21.4), grip[side].z - (hung.at?.[1] ?? 0)), `hand ${side} on the bar at step ${i}`).toBeLessThan(0.05);
      }
    });
  });
  it("swings or guides the hands instead of cutting through the shoulder", () => {
    if (move.tempo && move.hands && move.hands !== "swing") return;
    for (const side of SIDES) {
      const reach = ({ pos, shoulder }: Solved) => pos[`wrist.${side}`]!.distanceTo(shoulder[side]);
      const [a, b] = ends.map(reach) as [number, number];
      steps.forEach((step, i) => expect(reach(step), `reach ${side} at step ${i}`).toBeGreaterThan(Math.min(a, b) - 0.35));
    }
  });
  it("stays above the floor", () => {
    for (const { at, points } of looks) {
      let low = 0;
      for (let i = 1; i < points.length; i += 3) if (points[i]! < points[low * 3 + 1]!) low = (i - 1) / 3;
      expect(-points[low * 3 + 1]!, `${skin.boneOf(low)} at ${at}`).toBeLessThan(limit("floor"));
    }
  });
  it("carries travelling feet and knees clear of the floor", () => {
    if (!move.tempo || move.props?.some(({ kind }) => kind === "towel")) return;
    for (let i = 8; i <= 32; i += 3) {
      const [before, now] = [steps[i - 1]!.pos, steps[i]!.pos];
      const travelling = SIDES.flatMap((side) => ([["foot", /^(foot|toe)/], ["lowerleg01", /^(upperleg02|lowerleg01)/]] as const).filter(([joint]) => {
        const [a, b] = [before[`${joint}.${side}`]!, now[`${joint}.${side}`]!];
        // It may come down close to where it lands, or leave the floor gently.
        const near = ends.some(({ pos }) => { const end = pos[`${joint}.${side}`]!; return Math.hypot(end.x - b.x, end.z - b.z) < 1; });
        return !near && Math.hypot(a.x - b.x, a.z - b.z) > 0.1;
      }).map(([joint, bones]) => ({ side, joint, bones })));
      if (!travelling.length) continue;
      const points = skin.place(steps[i]!);
      for (const { side, joint, bones } of travelling) {
        let low = Infinity;
        for (let k = 0; k < points.length / 3; k++) if (points[k * 3 + 1]! < low && skin.boneOf(k).endsWith(side) && bones.test(skin.boneOf(k))) low = points[k * 3 + 1]!;
        expect(low, `${joint}.${side} at step ${i}`).toBeGreaterThan(limit("travel"));
      }
    }
  });
  it("keeps bands and cables outside the body", () => {
    for (const { at, solved, points } of looks) for (const { thing, prop } of things) {
      if (!prop.strands?.length) continue;
      prop.place?.(solved);
      // Hands close round what they hold, and feet stand on a band along the floor.
      const path = thing.kind === "band" ? thing.path : [];
      const holding = SIDES.filter((side) => thing.kind === "cable" || path.includes(`hand${side}`) || prop.strands!.some(({ line }) => [line[0]!, line.at(-1)!].some((end) => end.distanceTo(solved.grip[side]) < 1.2)));
      const ignore = (point: number, height: number) => { const bone = skin.boneOf(point); return holding.some((side) => bone.endsWith(side) && /^(wrist|meta|finger)/.test(bone)) || (height < 0.25 && /^(foot|toe)/.test(bone)); };
      for (const { line } of prop.strands) {
        const { depth, point } = buried(line, points, skin.facing(solved), skin.corners, holding.map((side) => solved.grip[side]), ignore);
        if (point >= 0) expect(depth, `${thing.kind} under ${skin.boneOf(point)} at ${at}`).toBeLessThan(limit("strand"));
      }
    }
  });
  it("goes through no equipment, and rests on what carries it", () => {
    for (const { at, solved, points } of looks) for (const { thing, prop } of things) {
      if (!prop.solids.length) continue;
      prop.place?.(solved);
      for (const part of prop.parts ?? []) {
        if (!part.solids.length) continue;
        const { depth, point } = depthIn(points, part);
        expect(depth, `${skin.boneOf(point)} in a moving part of the ${thing.kind} at ${at}`).toBeLessThan(limit("through"));
      }
      const { depth, point } = depthIn(points, prop);
      expect(depth, `${skin.boneOf(point)} in the ${thing.kind} at ${at}`).toBeLessThan(limit("through"));
      if (CARRIERS.includes(thing.kind)) expect(-depth, `gap to the ${thing.kind} at ${at}`).toBeLessThan(limit("gap"));
    }
  });
  it("is light enough for a phone", () => {
    let [triangles, meshes] = [0, 0];
    for (const { prop } of things) prop.object.traverse((part) => {
      const { geometry } = part as Mesh;
      if (geometry) { triangles += (geometry.index ?? geometry.getAttribute("position")).count / 3; meshes++; }
    });
    expect(triangles).toBeLessThan(5000);
    expect(triangles + skin.triangles).toBeLessThan(22_000);
    expect(meshes).toBeLessThanOrEqual(10);
  });
  it("starts the same both ways if it swaps sides", () => {
    if (!move.swap) return;
    const other = flip(ends[0]);
    for (const name of Object.keys(other.pos)) expect(other.pos[name]!.distanceTo(ends[0].pos[name]!), name).toBeLessThan(0.05);
    for (const { thing } of things) if ("at" in thing) expect(thing.at?.[0] ?? 0, `${thing.kind} in the middle`).toBe(0);
  });
});

it("notices a cable through the body, and not one beside it", () => {
  const points = skin.place(standing);
  const deep = (x: number) => buried([new Vector3(x, 12, 6), new Vector3(x, 12, -6)], points, skin.facing(standing), skin.corners, [], () => false).depth;
  expect(deep(0)).toBeGreaterThan(0.5);
  expect(deep(4.5)).toBe(0);
});

describe("the glow", () => {
  const parts = (move: Move) => { const [out, hold, back] = move.tempo!; return [out / 2, out + hold + back / 2].map((at) => moment(move, at).effort) as [number, number]; };
  const swing = (tempo: [number, number, number, number], extra = {}): Move => ({ poses: [{}, {}], camera: [0, 0], tempo, ...extra });

  it("leaves the two approved squats exactly as they were", () => {
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    for (const id of ["backpack-squat", "bodyweight-squat"] as const) {
      const [out, hold, back, rest] = MOVES[id].tempo;
      for (let i = 0; i < 400; i++) {
        const seconds = (i / 400) * (out + hold + back + rest);
        const [b, c, d] = [seconds - out, seconds - out - hold, seconds - out - hold - back];
        const was = b < 0 ? 0.35 * ease(seconds / out) : c < 0 ? 0.35 + 0.45 * ease(b / hold) : d < 0 ? 0.8 + 0.2 * Math.sin((c / back) * Math.PI) : 0.8 * (1 - ease(Math.min(1, d / Math.max(0.3, rest))));
        expect(moment(MOVES[id], seconds).effort).toBeCloseTo(was, 9);
      }
    }
  });
  it("is strongest in the quicker way, or where the movement says", () => {
    const [up, down] = parts(swing([1.2, 0.4, 2, 0.3]));
    expect(up).toBeGreaterThan(down + 0.4);
    const [lower, lift] = parts(swing([2, 0.4, 1.2, 0.3]));
    expect(lift).toBeGreaterThan(lower + 0.4);
    expect(effortOf(swing([2, 0.4, 1.2, 0.3], { effort: "out" }))).toBe("out");
    expect(effortOf({ poses: [{}], camera: [0, 0] })).toBe("both");
    for (const effort of parts(swing([1, 0, 1, 0], { effort: "both" }))) expect(effort).toBeGreaterThan(0.55);
  });
  it.each(["out", "back"] as const)("never flickers when the effort is %s", (effort) => {
    const move = swing([1.2, 0.3, 1.8, 0.4], { effort });
    for (let i = 1; i < 800; i++) expect(Math.abs(moment(move, i / 100).effort - moment(move, (i - 1) / 100).effort)).toBeLessThan(0.08);
  });
});

it("lightens equipment on a dark page, and only there", () => {
  const { object } = make({ kind: "barbell", load: "big" });
  const glow = (dark: boolean) => {
    (Stage.prototype as unknown as { tint: () => void }).tint.call({ props: [{ object }], dark });
    let most = 0;
    object.traverse((part) => { most = Math.max(most, (part as Mesh<BufferGeometry, MeshStandardMaterial>).material?.emissive.r ?? 0); });
    return most;
  };
  expect(glow(true)).toBeGreaterThan(0.01);
  expect(glow(false)).toBe(0);
});

it("lights only the working side, and the other one while mirrored", () => {
  const { light, swap, mesh } = skin.body;
  const red = () => {
    const [lit, at] = [mesh.geometry.getAttribute("lit"), mesh.geometry.getAttribute("position")];
    const count = { L: 0, R: 0 };
    for (let i = 0; i < lit.count; i++) if (lit.getX(i) || lit.getY(i)) count[at.getX(i) > 0 ? "L" : "R"]++;
    return count;
  };
  light({ main: ["quads"], help: ["calves"] });
  const both = red();
  expect(both.L).toBeGreaterThan(50);
  light({ main: ["quads"], help: ["calves"] }, "L");
  expect(red()).toEqual({ L: both.L, R: 0 });
  swap(true);
  expect(red()).toEqual({ L: 0, R: both.R });
  swap(false);
  expect(red()).toEqual({ L: both.L, R: 0 });
  light({ main: ["abs"], help: [] }, "L");
  expect(red().R).toBeGreaterThan(20);
  light({ main: ["quads"], help: ["calves"] });
  swap(true);
  expect(red()).toEqual(both);
});

describe("the rig", () => {
  const stand: Pose = { p: [0, 9.32, 0], th: 0, F: [1.3, 0.65, 0], fp: 0 };
  const halfway = (a: Pose, b: Pose, paths?: Parameters<Rig["tween"]>[3], t = 0.5) => rig.solve(rig.tween([a, b], [rig.solve(a), rig.solve(b)], t, paths));

  it("puts the middle of a grip where G says, and the hand square to the bar", () => {
    for (const G of [[3, 18, 1], [2.4, 10, 3], [4.5, 13, 2]] as P3[]) {
      const { grip, hold } = rig.solve({ ...stand, G, ax: [1, 0, 0], pn: [0, 0, 1], E: [1, -1, 0] });
      expect(far(grip.L, G)).toBeLessThan(0.01);
      expect(far(grip.R, mirror(G))).toBeLessThan(0.01);
      expect(Math.abs(new Vector3(1, 0, 0).applyQuaternion(hold.L).x)).toBeCloseTo(1, 4);
      expect(new Vector3(0, 0, 1).applyQuaternion(hold.L).z).toBeGreaterThan(0);
    }
  });
  it("lifts a heel without moving the ball of the foot", () => {
    for (const fp of [0, 20, 45]) expect(far(rig.solve({ ...stand, F: undefined, B: [1.3, 0.23, 1.4], fp, tp: 0 }).ball.L, [1.3, 0.23, 1.4])).toBeLessThan(0.01);
  });
  it("swings hands round the shoulder by default, and takes them straight or bowed when told", () => {
    const [a, b] = [{ ...stand, H: [2.5, 9.2, 0.6] as P3 }, { ...stand, H: [2.5, 18.5, 0.6] as P3 }];
    const reach = ({ pos, shoulder }: Solved) => pos["wrist.L"]!.distanceTo(shoulder.L);
    expect(reach(halfway(a, b))).toBeGreaterThan(4);
    expect(halfway(a, b, { hands: "straight" }).pos["wrist.L"]!.z).toBeCloseTo(0.6, 3);
    const bowed = halfway(a, b, { hands: "straight", bow: [0.5, 0, 2] });
    expect(bowed.pos["wrist.L"]!.z).toBeCloseTo(2.6, 3);
    expect(bowed.pos["wrist.L"]!.x + bowed.pos["wrist.R"]!.x).toBeCloseTo(0, 3);
  });
  it("keeps the elbow still when only the elbow bends", () => {
    const a: Pose = { ...stand, H: [2.6, 8.75, 0.6], E: [0, 0, -1], pn: [0, 0, 1] };
    const elbow = rig.solve(a).pos["lowerarm01.L"]!;
    const b: Pose = { ...a, H: elbow.clone().add(new Vector3(0, 0.8, 1).setLength(2.62)).toArray(), pn: [0, 1, -0.8] };
    const { hold } = rig.solve(a);
    const other = rig.solve(b).pos["lowerarm01.L"]!;
    for (const t of [0.25, 0.5, 0.75]) {
      const { pos, hold: now } = halfway(a, b, { hands: "hinge" }, t);
      expect(pos["lowerarm01.L"]!.distanceTo(elbow.clone().lerp(other, t))).toBeLessThan(0.2);
      expect(new Vector3(1, 0, 0).applyQuaternion(now.L).angleTo(new Vector3(1, 0, 0).applyQuaternion(hold.L))).toBeLessThan(0.4);
    }
  });
  it("curls in front of the body, never out to the side", () => {
    const a: Pose = { ...stand, G: [2.7, 7.9, 0.6], E: [0.1, 0, -1], pn: [0, 0, 1] };
    const b: Pose = { ...stand, G: [2.7, 13.4, 2.9], E: [0.1, -0.6, -1], pn: [0, 0.3, -1] };
    const [first, last] = [rig.solve(a).pos["wrist.L"]!.x, rig.solve(b).pos["wrist.L"]!.x];
    for (const t of [0.25, 0.5, 0.75]) {
      const { x, z } = halfway(a, b, { hands: "hinge" }, t).pos["wrist.L"]!;
      expect(Math.abs(x - (first + last) / 2)).toBeLessThan(0.5);
      expect(z).toBeGreaterThan(1);
    }
  });
  it("lets one hand grip while the other stays put", () => {
    const [a, b] = [{ ...stand, G: [2.5, 8.5, 1], HR: [-2, 9.5, 2] }, { ...stand, G: [2.5, 12, 2], HR: [-2, 9.5, 2] }] as [Pose, Pose];
    for (const t of [0, 0.5, 1]) expect(far(halfway(a, b, {}, t).pos["wrist.R"]!, [-2, 9.5, 2])).toBeLessThan(0.02);
  });
  it("doesn't turn an open right hand to suit what the left one holds", () => {
    const open: Pose = { ...stand, HR: [-2, 9.5, 2], pnR: [0, -1, 0], fdR: [0, 0, 1], openR: 1 };
    const [a, b] = [{ ...open, G: [2.5, 8.5, 1], ax: [0, 0, 1] }, { ...open, G: [2.5, 12, 2], ax: [0, 0, 1] }] as [Pose, Pose];
    const want = rig.solve({ ...open, H: [2.5, 9, 1] }).rot["wrist.R"]!;
    for (const t of [0, 0.5, 1]) for (const hands of ["swing", "straight", "hinge"] as const) expect(halfway(a, b, { hands }, t).rot["wrist.R"]!.angleTo(want), `${hands} at ${t}`).toBeLessThan(0.01);
  });
  it("keeps both hands square to a shared bar all the way", () => {
    const [a, b] = [{ ...stand, G: [2.1, 7.9, 1], ax: [1, 0, 0], pn: [0, 0, 1], E: [0.2, 0, -1] }, { ...stand, G: [2.1, 13.4, 3], ax: [1, 0, 0], pn: [0, 0.3, -1], E: [0.2, -0.6, -1] }] as [Pose, Pose];
    for (const hands of ["swing", "straight", "hinge"] as const) for (const t of [0.25, 0.5, 0.75]) {
      const { hold } = halfway(a, b, { hands }, t);
      for (const side of SIDES) expect(Math.abs(new Vector3(1, 0, 0).applyQuaternion(hold[side]).x), `${hands} ${side} at ${t}`).toBeGreaterThan(0.99);
    }
  });
  it("keeps the fingers closed while only the elbow bends", () => {
    const [a, b] = [{ ...stand, G: [2.7, 7.9, 0.6], E: [0.1, 0, -1], pn: [0, 0, 1], ax: [1, 0, 0] }, { ...stand, G: [2.7, 13.4, 2.9], E: [0.1, -0.6, -1], pn: [0, 0.3, -1], ax: [1, 0, 0] }] as [Pose, Pose];
    const curled = ({ rot }: Solved, name: string) => rot[`wrist.${name.slice(-1)}`]!.clone().invert().multiply(rot[name]!);
    for (const t of [0.001, 0.25, 0.5, 0.75, 0.999]) for (const name of ["finger1-2.L", "finger3-2.L", "finger1-2.R", "finger3-2.R"]) expect(curled(halfway(a, b, { hands: "hinge" }, t), name).angleTo(curled(rig.solve(a), name)), `${name} at ${t}`).toBeLessThan(0.01);
  });
  it("turns a straight body round planted feet, without bending the knees", () => {
    const line = { B: [0.8, 0.3, -12.5], tp: 5, H: [3, 0.36, 0], E: [0.8, 0, -1], pn: [0, -1, 0] } as Pose;
    const [a, b] = [{ ...line, p: [0, 4.23, -4.18], th: 68, fp: 70 }, { ...line, p: [0, 2, -3.53], th: 84, fp: 82 }] as [Pose, Pose];
    const bent = ({ pos }: Solved) => degrees(new Vector3().subVectors(pos["lowerleg01.L"]!, pos["upperleg01.L"]!).angleTo(new Vector3().subVectors(pos["foot.L"]!, pos["lowerleg01.L"]!)));
    const most = Math.max(bent(rig.solve(a)), bent(rig.solve(b)));
    for (const t of [0.25, 0.5, 0.75]) expect(bent(halfway(a, b, { hands: "straight" }, t))).toBeLessThan(most + 1);
  });
  it("presses a flat hand level, thumb and all", () => {
    const [solved, plain] = [1, 0].map((flat) => rig.solve({ ...stand, H: [3, 9, 3], pn: [0, -1, 0], fd: [0, 0, 1], E: [1, 0, -1], open: 1, flat }));
    const drop = ({ pos }: Solved) => pos["finger1-1.R"]!.y - pos["finger1-3.R"]!.y;
    expect(Math.abs(drop(solved!))).toBeLessThan(0.02);
    expect(drop(plain!)).toBeGreaterThan(0.05);
  });
  it("closes the fingers and thumb around a bar without going through it", () => {
    const solved = rig.solve({ ...stand, G: [3, 12, 3], ax: [1, 0, 0], pn: [0, 0, 1], E: [1, -1, 0] });
    for (const finger of [1, 2, 3, 4, 5]) for (const part of [2, 3]) {
      const at = solved.pos[`finger${finger}-${part}.L`]!;
      const away = Math.hypot(at.y - 12, at.z - 3);
      expect(away, `finger ${finger}, joint ${part}`).toBeGreaterThan(0.2);
      if (finger > 1) expect(away, `finger ${finger}, joint ${part}`).toBeLessThan(0.45);
    }
  });
  it("lifts a foot that steps, and leaves the other", () => {
    const { pos } = halfway({ ...stand, FR: [-1.3, 0.65, 0] }, { ...stand, FR: [-1.3, 0.65, -5] }, { feet: "straight", step: 0.8 });
    expect(pos["foot.R"]!.y).toBeCloseTo(1.45, 3);
    expect(pos["foot.L"]!.y).toBeCloseTo(0.65, 3);
  });
  it("lands a stepping foot early with lead, and keeps it there", () => {
    const [a, b] = [{ ...stand, BR: [-1.1, 0.23, 1.4], fpR: 0 }, { ...stand, p: [0, 6, -2], BR: [-1.1, 0.23, -5], fpR: 60 }] as [Pose, Pose];
    const paths = { feet: "straight", step: 0.8, lead: 0.5 } as const;
    expect(halfway(a, b, paths, 0.25).ball.R.y).toBeGreaterThan(0.9);
    for (const t of [0.5, 0.75]) expect(far(halfway(a, b, paths, t).ball.R, [-1.1, 0.23, -5])).toBeLessThan(0.02);
    expect(far(halfway(a, b, { feet: "straight" }, 0.5).ball.R, [-1.1, 0.23, -5])).toBeGreaterThan(3);
  });
  it("mirrors a solved pose, and twice gives it back", () => {
    const pose: Pose = { ...stand, H: [3, 12, 3], HR: [-2, 8.9, 0.5], FR: [-1.5, 1, -2] };
    const swapped: Pose = { ...stand, H: [2, 8.9, 0.5], HR: [-3, 12, 3], F: [1.5, 1, -2], FR: [-1.3, 0.65, 0] };
    const [once, want] = [flip(rig.solve(pose)), rig.solve(swapped)];
    for (const name of Object.keys(want.pos)) {
      expect(once.pos[name]!.distanceTo(want.pos[name]!), name).toBeLessThan(0.02);
      expect(once.rot[name]!.angleTo(want.rot[name]!), name).toBeLessThan(0.05);
    }
    const back = flip(flip(rig.solve(pose)));
    expect(back.pos["wrist.L"]!.distanceTo(rig.solve(pose).pos["wrist.L"]!)).toBe(0);
    expect(back.rot.root!.angleTo(new Quaternion())).toBeLessThan(1);
  });
});
