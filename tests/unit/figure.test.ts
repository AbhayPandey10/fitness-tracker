import { existsSync, readFileSync } from "node:fs";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { isLive, LIVE, MODEL_FILES, stillOf } from "@/features/exercises/figure/live";
import { MOVES } from "@/features/exercises/figure/moves";
import { Rig, type BoneData, type P3, type Pose, type Solved } from "@/features/exercises/figure/rig";
import { parseExercises } from "@/features/exercises/parse";

const file = (address: string) => `public${address.split("?")[0]}`;
const rig = new Rig((JSON.parse(readFileSync(file(MODEL_FILES[0]), "utf8")) as { bones: BoneData[] }).bones);
const library = new Set(["upper", "lower"].flatMap((half) => parseExercises(readFileSync(`prisma/data/exercises-${half}.txt`, "utf8"))).map(({ id }) => id));
const SIDES = ["L", "R"] as const;
const LIMBS = [["upperarm01", "lowerarm01"], ["lowerarm01", "wrist"], ["upperleg01", "lowerleg01"], ["lowerleg01", "foot"]] as const;
const standing = rig.solve({ p: [0, 9.32, 0] });
const mirror = ([x, y, z]: P3): P3 => [-x, y, z];
const target = (pose: Pose, name: "H" | "F", side: "L" | "R") => (side === "L" ? pose[name] : (pose[`${name}R`] ?? (pose[name] && mirror(pose[name]))));
const far = (a: Vector3, b: P3) => a.distanceTo(new Vector3(...b));

it("knows which exercises have a live figure", () => {
  expect(isLive("bodyweight-squat")).toBe(true);
  expect(isLive("toString")).toBe(false);
  expect(isLive(undefined)).toBe(false);
});

describe.each(LIVE)("%s", (id) => {
  const { poses, tempo, bend, camera } = MOVES[id];
  const ends: [Solved, Solved] = [rig.solve(poses[0]), rig.solve(poses[1])];
  const steps = Array.from({ length: 41 }, (_, i) => rig.solve(rig.tween(poses, ends, i / 40)));

  it("is in the library, with a still for light and dark", () => {
    expect(library).toContain(id);
    for (const dark of [false, true]) expect(existsSync(file(stillOf(id, dark))), stillOf(id, dark)).toBe(true);
  });
  it("has sensible timing and a camera above the floor", () => {
    expect(tempo.every((part) => part >= 0) && tempo[0] > 0.3 && tempo[2] > 0.3).toBe(true);
    expect(bend ?? 0).toBeLessThan(170);
    expect(camera[1]).toBeGreaterThanOrEqual(0);
  });
  it("starts and ends exactly in its two poses", () => {
    expect(rig.tween(poses, ends, 0)).toBe(poses[0]);
    expect(rig.tween(poses, ends, 1)).toBe(poses[1]);
    for (const [t, end] of [[0.0001, ends[0]], [0.9999, ends[1]]] as const) {
      const near = rig.solve(rig.tween(poses, ends, t));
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
      for (const side of SIDES) for (const [name, bone] of [["H", "wrist"], ["F", "foot"]] as const) {
        const want = target(pose, name, side);
        if (want) expect(far(ends[i]!.pos[`${bone}.${side}`]!, want), `${name}${side} in pose ${i + 1}`).toBeLessThan(0.05);
      }
    });
  });
  it("bends knees forwards, and elbows the way the pose says", () => {
    const offset = (pos: Solved["pos"], [from, joint, to]: string[]) => {
      const line = new Vector3().subVectors(pos[to!]!, pos[from!]!).normalize();
      const out = new Vector3().subVectors(pos[joint!]!, pos[from!]!);
      return out.addScaledVector(line, -out.dot(line));
    };
    steps.forEach(({ pos, rot }, i) => {
      for (const side of SIDES) {
        const knee = offset(pos, ["upperleg01", "lowerleg01", "foot"].map((name) => `${name}.${side}`));
        expect(knee.dot(new Vector3(0, 0, 1).applyQuaternion(rot.root!)), `knee ${side} at step ${i}`).toBeGreaterThan(0);
        const { E, ER } = rig.tween(poses, ends, i / 40);
        const way = side === "L" ? E : (ER ?? (E && mirror(E)));
        const elbow = offset(pos, ["upperarm01", "lowerarm01", "wrist"].map((name) => `${name}.${side}`));
        if (way) expect(elbow.dot(new Vector3(...way)), `elbow ${side} at step ${i}`).toBeGreaterThan(0);
      }
    });
  });
  it("points the toes where the pose says, never inwards", () => {
    poses.forEach((pose, i) => {
      expect(pose.ft ?? 0).toBeGreaterThanOrEqual(0);
      if (pose.fp !== 0) return;
      for (const side of SIDES) for (const name of ["foot", "toe2-1"]) {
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
    steps.forEach(({ pos }, i) => {
      for (const side of SIDES) for (const name of [`wrist.${side}`, `lowerarm01.${side}`, `lowerleg01.${side}`]) {
        if (i) expect(pos[name]!.distanceTo(steps[i - 1]!.pos[name]!), `${name} at step ${i}`).toBeLessThan(0.6);
        // The trunk is at least 0.9 thick around the line from hips to neck.
        line.subVectors(pos.neck01!, pos.root!);
        const along = Math.max(0, Math.min(1, middle.subVectors(pos[name]!, pos.root!).dot(line) / line.lengthSq()));
        expect(middle.copy(pos.root!).addScaledVector(line, along).distanceTo(pos[name]!), `${name} at step ${i}`).toBeGreaterThan(0.9);
      }
    });
  });
});
