import type { P3 } from "./rig";
import { pack } from "./props/backpack";
import { barbell, dumbbell, sharedDumbbell, type Load } from "./props/held";
import type { Prop } from "./props/kit";
import { bench, cableMachine, chair, door, footplate, legMachine, pullupBar, rack, seat, stand, step, table, towel, wall, type End, type Spot } from "./props/scene";
import { band, type Point } from "./props/strand";

export type { Prop };
/** Everything an exercise can hold, stand on, lie on or pull. Sizes and heights are in decimetres, and heights are the top of the thing. */
export type Thing =
  // Held. They follow the hands, so only the hands need placing.
  | { kind: "backpack"; held: "chest" | "low" | "L" | "R" }
  | { kind: "dumbbell"; in: "L" | "R" }
  | { kind: "dumbbell"; in: "both"; along?: P3; by?: "chest" | "hands"; lean?: number }
  | { kind: "barbell"; load?: Load; pad?: boolean }
  // Stretched. They are placed for every picture.
  | { kind: "band"; path: Point[] }
  | ({ kind: "cable"; pulley: number; end: End; to?: "hands" | "L" | "R" } & Spot)
  // Standing in the room.
  | ({ kind: "chair" } & Spot)
  | ({ kind: "bench"; height?: number; back?: number; length?: number; width?: number } & Spot)
  | ({ kind: "table"; height?: number; size?: [number, number] } & Spot)
  | ({ kind: "step"; height?: number; size?: [number, number] } & Spot)
  | ({ kind: "pullup-bar"; height?: number } & Spot)
  | ({ kind: "rack"; hooks?: number; arms?: number } & Spot)
  | ({ kind: "door"; anchor?: number } & Spot)
  | ({ kind: "wall"; height?: number } & Spot)
  | ({ kind: "seat"; height?: number; thighs?: [number, number] } & Spot)
  | ({ kind: "footplate"; height?: number; tilt?: number } & Spot)
  | { kind: "leg-extension" }
  | { kind: "leg-curl" }
  | { kind: "towel" };

/** Builds a thing. The stage keeps each one and uses it again whenever an exercise asks for exactly the same. */
export function make(thing: Thing): Prop {
  switch (thing.kind) {
    case "backpack": return pack(thing.held);
    case "dumbbell": return thing.in === "both" ? sharedDumbbell(thing.along ?? [0, 1, 0], thing.by ?? "chest", thing.lean ?? 0.6) : dumbbell(thing.in);
    case "barbell": return barbell(thing.load ?? "big", thing.pad ?? false);
    case "band": return band(thing.path);
    case "cable": return cableMachine(thing, thing.pulley, thing.end, thing.to ?? "hands");
    case "chair": return stand(chair(), thing);
    case "bench": return stand(bench(thing.height ?? 4.4, thing.back ?? 0, thing.length ?? 11, thing.width ?? 2.9), thing);
    case "table": return stand(table(thing.height ?? 7.6, thing.size ?? [11, 7]), thing);
    case "step": return stand(step(thing.height ?? 3.5, thing.size ?? [5, 3.6]), thing);
    case "pullup-bar": return stand(pullupBar(thing.height ?? 21.4), thing);
    case "rack": return stand(rack(thing.hooks ?? 10.8, thing.arms ?? 6.3), thing);
    case "door": return stand(door(thing.anchor), thing);
    case "wall": return stand(wall(thing.height ?? 19), thing);
    case "seat": return stand(seat(thing.height ?? 4.8, thing.thighs), thing);
    case "footplate": return stand(footplate(thing.height ?? 1.6, thing.tilt ?? 30), thing);
    case "leg-extension": return legMachine("extension");
    case "leg-curl": return legMachine("curl");
    case "towel": return towel();
  }
}
