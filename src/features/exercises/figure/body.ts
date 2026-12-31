import { Bone, BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix4, MeshBasicMaterial, MeshStandardMaterial, Skeleton, SkinnedMesh, type IUniform } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MODEL_FILES } from "./live";
import { compact, leanSurface, lamps, type Lamps } from "./lean";
import { Rig, type BoneData, type Solved } from "./rig";

type Head = { vertices: number; indices: number; points: number; order: number; outline: number; shadow: number; phone: number; position: number; fibre: number; edge: number; keys: string[]; bones: BoneData[] };
const STRIDE = 32;
/** Muscles across the middle of the body, which work as one even in one-sided exercises. */
const MIDDLE = ["abs", "lback"];
/** Which parts of the model light up for each layer name in the muscle map. */
export type Muscles = { main: readonly string[]; help: readonly string[] };

/** The one body every exercise shares. */
export type Body = {
  rig: Rig; mesh: SkinnedMesh; outline: SkinnedMesh | null; uniforms: Record<"effort" | "pixel" | "night", IUniform<number>>; lamps: Lamps; pose: (solved: Solved) => void;
  /** With a side, only that side's muscles light up. */
  light: (muscles: Muscles, side?: "L" | "R") => void;
  /** Lights the other side instead, while a movement is mirrored. */
  swap: (on: boolean) => void;
};

/** `phone` loads the lighter set of triangles. */
export async function loadBody(phone: boolean): Promise<Body> {
  const [head, data] = await Promise.all([
    fetch(MODEL_FILES[0]).then((r) => { if (!r.ok) throw new Error("No model"); return r.json() as Promise<Head>; }),
    fetch(MODEL_FILES[1]).then((r) => { if (!r.ok) throw new Error("No model"); return r.arrayBuffer(); }),
    MeshoptDecoder.ready,
  ]);
  const count = head.vertices;
  const points = new Uint8Array(count * STRIDE);
  MeshoptDecoder.decodeVertexBuffer(points, count, STRIDE, new Uint8Array(data, 0, head.points));
  const triangles = (length: number, at: number, size?: number) => {
    const list = new Uint32Array(length);
    MeshoptDecoder.decodeIndexBuffer(new Uint8Array(list.buffer), length, 4, new Uint8Array(data, at, size));
    return new BufferAttribute(list, 1);
  };
  const [second, third] = [head.points + head.order, head.points + head.order + head.shadow];

  const view = new DataView(points.buffer);
  const make = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(array: T, size: number, read: (at: number, k: number) => number) => {
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) array[i * size + k] = read(i * STRIDE, k);
    return array;
  };
  let geometry = new BufferGeometry();
  if (!phone) geometry.setIndex(triangles(head.indices, head.points, head.order));
  geometry.setAttribute("position", new Float32BufferAttribute(make(new Float32Array(count * 3), 3, (o, k) => view.getInt16(o + k * 2, true) * head.position), 3));
  geometry.setAttribute("fibre", new Float32BufferAttribute(make(new Float32Array(count * 4), 4, (o, k) => (k === 3 ? 1 - view.getUint8(o + 7) : view.getInt16(o + 8 + k * 2, true) * head.fibre)), 4));
  geometry.setAttribute("normal", new BufferAttribute(make(new Int8Array(count * 4), 4, (o, k) => (k === 3 ? 0 : view.getInt8(o + 16 + k))), 4, true));
  geometry.setAttribute("looks", new BufferAttribute(make(new Uint8Array(count * 4), 4, (o, k) => view.getUint8(o + 20 + k)), 4, true));
  geometry.setAttribute("edge", new BufferAttribute(make(new Int8Array(count * 2), 2, (o, k) => view.getInt8(o + 14 + k)), 2, true));
  geometry.setAttribute("skinIndex", new BufferAttribute(make(new Uint16Array(count * 4), 4, (o, k) => view.getUint8(o + 24 + k)), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(make(new Uint8Array(count * 4), 4, (o, k) => view.getUint8(o + 28 + k)), 4, true));
  // Which muscle each point belongs to, and how much hair it has.
  geometry.setAttribute("kind", new BufferAttribute(make(new Uint8Array(count * 2), 2, (o, k) => view.getUint8(o + (k ? 19 : 6))), 2));
  if (phone) geometry = compact(geometry, triangles(head.phone, third).array as Uint32Array);
  const kind = geometry.getAttribute("kind");
  geometry.deleteAttribute("kind");
  // The second one is for mirrored repetitions, so swapping sides costs nothing while moving.
  const lits = [0, 1].map(() => new BufferAttribute(new Uint8Array(kind.count * 4), 4, true)) as [BufferAttribute, BufferAttribute];
  geometry.setAttribute("lit", lits[0]);
  const place = geometry.getAttribute("position");
  let sided = false;
  const eye = head.keys.indexOf("eyes");

  const rig = new Rig(head.bones);
  const bones = rig.bones.map(({ name }) => { const bone = new Bone(); bone.name = name; return bone; });
  const uniforms = { effort: { value: 0 }, pixel: { value: 0.05 }, night: { value: 0 }, reach: { value: head.edge } };
  const lights = lamps();
  const mesh = new SkinnedMesh(geometry, phone ? leanSurface({ ...uniforms, ...lights }) : surface(uniforms));
  mesh.add(...bones);
  mesh.bind(new Skeleton(bones, rig.bones.map(({ head: at }) => new Matrix4().makeTranslation(-at.x, -at.y, -at.z))), new Matrix4());
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return {
    rig, mesh, outline: phone ? null : shadowOf(mesh, triangles(head.outline, second, head.shadow)), uniforms, lamps: lights,
    pose: (solved) => rig.bones.forEach(({ name }, i) => { bones[i]!.position.copy(solved.pos[name]!); bones[i]!.quaternion.copy(solved.rot[name]!); }),
    swap: (on) => { const lit = lits[on && sided ? 1 : 0]; if (geometry.getAttribute("lit") !== lit) geometry.setAttribute("lit", lit); },
    light: ({ main, help }, side) => {
      const level = head.keys.map((key) => (main.includes(key) ? 2 : help.includes(key) ? 1 : 0));
      const middle = head.keys.map((key) => MIDDLE.includes(key));
      sided = side !== undefined;
      geometry.setAttribute("lit", lits[0]);
      lits.slice(0, sided ? 2 : 1).forEach((lit, other) => {
        const way = !side ? 0 : (side === "L") === !other ? 1 : -1;
        for (let i = 0; i < kind.count; i++) { const value = middle[kind.getX(i)] || place.getX(i) * way >= 0 ? level[kind.getX(i)] : 0; lit.setXYZW(i, value === 2 ? 1 : 0, value === 1 ? 1 : 0, kind.getY(i) / 255, kind.getX(i) === eye ? 1 : 0); }
        lit.needsUpdate = true;
      });
    },
  };
}

/** A light version that only throws shadows. It shares its points and bones with the figure and is never seen itself. */
function shadowOf(mesh: SkinnedMesh, triangles: BufferAttribute) {
  const simple = new BufferGeometry();
  simple.setIndex(triangles);
  for (const name of ["position", "normal", "skinIndex", "skinWeight"]) simple.setAttribute(name, mesh.geometry.getAttribute(name));
  const outline = new SkinnedMesh(simple, new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  outline.bind(mesh.skeleton, new Matrix4());
  outline.frustumCulled = false;
  outline.castShadow = true;
  return outline;
}

/**
 * Drawn like an anatomy plate: pale muscle that darkens towards its edges, a crisp line where two muscles meet, and pen strokes along the fibres.
 * Every line is sized from the size of a pixel on the figure, so it stays fine and steady however far away the camera is.
 */
function surface(uniforms: Record<string, IUniform>) {
  const material = new MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 fibre, looks, lit;\nattribute vec2 edge;\nuniform float reach;\nvarying vec3 vRest;\nvarying vec4 vFibre, vLooks, vLit;\nvarying vec2 vEdge;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vFibre = fibre; vLooks = looks; vLit = lit; vEdge = edge * reach;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform float effort, pixel, night;
varying vec3 vRest;
varying vec4 vFibre, vLooks, vLit;
varying vec2 vEdge;
float redness, skin;
float spot(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(spot(i), spot(i + vec3(1,0,0)), f.x), mix(spot(i + vec3(0,1,0)), spot(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(spot(i + vec3(0,0,1)), spot(i + vec3(1,0,1)), f.x), mix(spot(i + vec3(0,1,1)), spot(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float spot(vec2 p) { p = fract(p * vec2(.3183099, .3678794) + .1) * 17.; return fract(p.x * p.y * (p.x + p.y)); }
// Changes along one stroke only, so it needs half the work of a flat noise.
float along(float row, float y) { float i = floor(y), f = y - i; f = f * f * (3. - 2. * f); return mix(spot(vec2(row, i)), spot(vec2(row, i + 1.)), f); }
float noise(vec2 x) {
  vec2 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(spot(i), spot(i + vec2(1,0)), f.x), mix(spot(i + vec2(0,1)), spot(i + vec2(1,1)), f.x), f.y);
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
skin = smoothstep(.35, .65, vLooks.x);
float tendon = vLooks.y * (1. - skin), crease = vLooks.z, open = vLooks.w, flesh = 1. - skin;
// Slow, uneven change over the body, from two waves instead of a noise, which costs a third as much.
float drift = .5 + .25 * (sin(vRest.x * 5.1 + 2.3 * sin(vRest.y * 1.9)) + sin(vRest.z * 4.7 + vRest.y * 3.1));
// Distance to the edge of this muscle. One of the two values changes sign exactly on the edge. The line there varies in weight, as a pen does.
vec2 gap = abs(vEdge), blur = fwidth(vEdge);
float inside = min(gap.x, gap.y), wide = max(.007, pixel * .32) * (.45 + 1.1 * drift);
vec2 crossing = 1. - smoothstep(vec2(wide) * .4, vec2(wide) * 1.3 + blur, gap);
float seam = max(crossing.x, crossing.y) * (.55 + .45 * smoothstep(.25, .6, drift)) * (1. - .85 * smoothstep(0., .25, vLooks.x)) * (1. - .75 * smoothstep(.75, 1., tendon));
float rimward = (1. - smoothstep(0., .20, inside)) * flesh;
// Pen strokes along the fibres. Fibre x counts across them and y runs along them. Each stroke starts, swells and stops on its own.
float known = smoothstep(.5, 1., vFibre.w) * flesh;
float across = vFibre.x * min(.62, .036 / (pixel * 3.)) + (drift - .5) * .3;
float span = max(length(vec2(dFdx(across), dFdy(across))), 1e-4), row = floor(across);
float weight = mix(.24, 1., rimward) * smoothstep(.25, .85, along(floor(row * 7.31 + vFibre.z), vFibre.y * 1.5) + .22 * rimward + .06);
float nib = min(.26 * weight, span * 1.1), drawn = max(nib, span * .6);
float stroke = (1. - smoothstep(drawn - span * .5, drawn + span * .5, abs(fract(across) - .5))) * min(1., nib / drawn) * smoothstep(.62, .36, span) * known;
// Fine grain between the strokes, for close-ups.
vec2 thread = vec2(vFibre.x * min(1.1, .036 / (pixel * 2.4)) + vFibre.z, vFibre.y * .8);
float tint = (noise(thread) - .5) * smoothstep(.8, .35, length(fwidth(thread))) * known;
tendon = clamp(tendon + tint * 1.1 * tendon * (1. - tendon) * 4., 0., 1.);
vec3 tone = mix(vec3(.83, .83, .825), vec3(.91, .91, .905), tendon) * (1. + tint * .30);
// Skin deepens from the wrists and ankles to the tips.
float far = max(smoothstep(4.95, 5.8, abs(vRest.x)), smoothstep(-.1, 2., vRest.z) * step(vRest.y, -6.9)) * step(vRest.y, 6.);
tone *= 1. - .28 * smoothstep(1.9, 2.8, abs(vRest.x)) * step(0., vRest.y);
tone = mix(tone, vec3(.72, .718, .714) * mix(vRest.y > 6. ? mix(.91, 1., night) : mix(1., .62, max(smoothstep(-7.2, -7.75, vRest.y), step(0., vRest.y) * smoothstep(4.6, 5.15, abs(vRest.x)))), .13, far * .75), skin);
// Face: light stubble, eyebrows, lips and eyes. Hair follows the same strands as its shape.
// These are measured on the head before it was sized to the body, so the size is taken out first.
vec3 full = vec3(vRest.x, 6.6 + (vRest.y + .13 - 6.6) / .93, .6 + (vRest.z - .6) / .93); full.x /= .93;
vec3 face = vec3(abs(full.x), full.yz);
float head = skin * step(6.5, vRest.y), hair = smoothstep(.2, .8, vLit.z) * head, ball = step(.5, vLit.w);
if (head > .01) {
float stubble = head * smoothstep(7.8, 7.5, face.y - .3 * smoothstep(.35, .62, face.x)) * smoothstep(.55, .85, face.z) * (1. - smoothstep(.1, .02, abs(face.y - 7.47)) * smoothstep(.27, .2, face.x) * step(1.3, face.z));
tone = mix(tone, tone * (.70 + .16 * noise(full * 60.)), stubble * .42);
float arch = 8.325 + .035 * smoothstep(.1, .44, face.x) - .06 * smoothstep(.42, .62, face.x);
float brow = head * smoothstep(1., .55, abs(face.y - arch) / mix(.054, .036, smoothstep(.2, .58, face.x)) + .25 * noise(full * vec3(70., 25., 25.))) * smoothstep(.10, .15, face.x) * smoothstep(.60, .52, face.x) * step(1., face.z);
tone = mix(tone, vec3(.055, .052, .05), brow * .82);
float across = full.x + .32 * full.z + .05 * sin(full.z * 5. + full.x * 3.);
float strand = noise(vec3(across * 38., full.z * 3., full.y * 2.)) * .6 + noise(vec3(across * 90., full.z * 5., full.y * 3.)) * .4;
tone = mix(tone, vec3(.052, .048, .045) * (.45 + 1.25 * strand), hair * mix(.42, 1., smoothstep(7.95, 8.75, face.y)));
float gaze = distance(face.xy, vec2(.293, 8.222));
tone = mix(tone, mix(mix(vec3(.02), vec3(.16, .17, .18), smoothstep(.024, .032, gaze)), vec3(.62, .61, .60), smoothstep(.066, .078, gaze)), ball);
}
float main = smoothstep(.3, .7, vLit.x), help = smoothstep(.3, .7, vLit.y);
float glow = smoothstep(.02, .42, inside) * (.55 + .7 * drift) + tint * .35;
vec3 red = mix(vec3(.16, .010, .006), vec3(.54, .062, .032), smoothstep(0., .55, glow));
red = mix(red, mix(vec3(.72, .135, .078), vec3(.86, .20, .13), effort), smoothstep(.5, 1.25, glow));
vec3 pale = mix(vec3(.42, .13, .10), vec3(.84, .44, .37), smoothstep(0., 1., glow));
tone = mix(tone, pale, help * (1. - .8 * tendon));
tone = mix(tone, red, main * (1. - .8 * tendon));
redness = main * (1. - .8 * tendon);
vec3 ink = mix(vec3(.085), vec3(.09, .006, .004), max(redness, help * .6));
tone *= mix(1., .50, rimward * (1. - .6 * redness));
tone = mix(tone, ink, stroke * mix(.34, .66, redness) * (1. - .35 * tendon));
tone = mix(tone, ink * .6, seam * .55);
tone *= 1. - .8 * crease * mix(.35, 1., skin);
// Folds are darker, and warmer where the muscle is red.
float deep = mix(.28, 1., smoothstep(.06, .76, open));
diffuseColor.rgb = tone * mix(vec3(deep), vec3(deep * .35 + .65 * sqrt(deep), deep, deep), redness * .6);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(.50, .47, redness), .66, skin * .6);\nroughnessFactor = mix(mix(roughnessFactor, .42, vLit.z * skin), .12, step(.5, vLit.w));")
      .replace("#include <emissivemap_fragment>", `// The outline of every form falls into shade, as a pencil would draw it.
float facing = saturate(dot(normal, normalize(vViewPosition)));
float turned = pow(1. - facing, 2.2) * (1. - .55 * smoothstep(.0, 1., vLit.w));
diffuseColor.rgb *= mix(1., .42, turned * mix(1., .55, night));
totalEmissiveRadiance += redness * vec3(.10, .008, .003) * (.25 + .75 * effort);`);
  };
  return material;
}
