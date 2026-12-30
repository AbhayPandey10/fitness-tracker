import { Bone, BufferAttribute, BufferGeometry, Float32BufferAttribute, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh, type IUniform } from "three";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { MODEL_FILES } from "./moves";
import { Rig, type BoneData, type Solved } from "./rig";

type Head = { vertices: number; indices: number; points: number; position: number; fibre: number; keys: string[]; bones: BoneData[] };
const STRIDE = 32;
/** Which parts of the model light up for each layer name in the muscle map. */
export type Muscles = { main: readonly string[]; help: readonly string[] };

/** The one body every exercise shares. */
export type Body = { rig: Rig; mesh: SkinnedMesh; uniforms: { effort: IUniform<number> }; pose: (solved: Solved) => void; light: (muscles: Muscles) => void };

export async function loadBody(): Promise<Body> {
  const [head, data] = await Promise.all([
    fetch(MODEL_FILES[0]).then((r) => { if (!r.ok) throw new Error("No model"); return r.json() as Promise<Head>; }),
    fetch(MODEL_FILES[1]).then((r) => { if (!r.ok) throw new Error("No model"); return r.arrayBuffer(); }),
    MeshoptDecoder.ready,
  ]);
  const count = head.vertices;
  const points = new Uint8Array(count * STRIDE);
  MeshoptDecoder.decodeVertexBuffer(points, count, STRIDE, new Uint8Array(data, 0, head.points));
  const index = new Uint32Array(head.indices);
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(index.buffer), head.indices, 4, new Uint8Array(data, head.points));

  const view = new DataView(points.buffer);
  const make = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(array: T, size: number, read: (at: number, k: number) => number) => {
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) array[i * size + k] = read(i * STRIDE, k);
    return array;
  };
  const geometry = new BufferGeometry();
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.setAttribute("position", new Float32BufferAttribute(make(new Float32Array(count * 3), 3, (o, k) => view.getInt16(o + k * 2, true) * head.position), 3));
  geometry.setAttribute("fibre", new Float32BufferAttribute(make(new Float32Array(count * 4), 4, (o, k) => (k === 3 ? 1 - view.getUint8(o + 7) : view.getInt16(o + 8 + k * 2, true) * head.fibre)), 4));
  geometry.setAttribute("normal", new BufferAttribute(make(new Int8Array(count * 4), 4, (o, k) => (k === 3 ? 0 : view.getInt8(o + 16 + k))), 4, true));
  geometry.setAttribute("looks", new BufferAttribute(make(new Uint8Array(count * 4), 4, (o, k) => view.getUint8(o + 20 + k)), 4, true));
  geometry.setAttribute("skinIndex", new BufferAttribute(make(new Uint16Array(count * 4), 4, (o, k) => view.getUint8(o + 24 + k)), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(make(new Uint8Array(count * 4), 4, (o, k) => view.getUint8(o + 28 + k)), 4, true));
  const lit = new BufferAttribute(new Uint8Array(count * 4), 4, true);
  geometry.setAttribute("lit", lit);
  const muscle = make(new Uint8Array(count), 1, (o) => view.getUint8(o + 6));

  const hair = make(new Uint8Array(count), 1, (o) => view.getUint8(o + 19));
  const eye = head.keys.indexOf("eyes");

  const rig = new Rig(head.bones);
  const bones = rig.bones.map(({ name }) => { const bone = new Bone(); bone.name = name; return bone; });
  const uniforms = { effort: { value: 0 } };
  const mesh = new SkinnedMesh(geometry, surface(uniforms));
  mesh.add(...bones);
  mesh.bind(new Skeleton(bones, rig.bones.map(({ head: at }) => new Matrix4().makeTranslation(-at.x, -at.y, -at.z))), new Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = mesh.receiveShadow = true;

  return {
    rig, mesh, uniforms,
    pose: (solved) => rig.bones.forEach(({ name }, i) => { bones[i]!.position.copy(solved.pos[name]!); bones[i]!.quaternion.copy(solved.rot[name]!); }),
    light: ({ main, help }) => {
      const level = head.keys.map((key) => (main.includes(key) ? 2 : help.includes(key) ? 1 : 0));
      for (let i = 0; i < count; i++) { const value = level[muscle[i]!]; lit.setXYZW(i, value === 2 ? 1 : 0, value === 1 ? 1 : 0, hair[i]! / 255, muscle[i] === eye ? 1 : 0); }
      lit.needsUpdate = true;
    },
  };
}

/** Porcelain muscle with fine fibres. Working muscles turn red and glow a little as the effort rises. */
function surface(uniforms: Record<string, IUniform>) {
  const material = new MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 fibre, looks, lit;\nvarying vec3 vRest;\nvarying vec4 vFibre, vLooks;\nvarying vec4 vLit;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvRest = position; vFibre = fibre; vLooks = looks; vLit = lit;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
uniform float effort;
varying vec3 vRest;
varying vec4 vFibre, vLooks;
varying vec4 vLit;
float redness;
float spot(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(spot(i), spot(i + vec3(1,0,0)), f.x), mix(spot(i + vec3(0,1,0)), spot(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(spot(i + vec3(0,0,1)), spot(i + vec3(1,0,1)), f.x), mix(spot(i + vec3(0,1,1)), spot(i + vec3(1,1,1)), f.x), f.y), f.z);
}`)
      .replace("#include <color_fragment>", `#include <color_fragment>
float skin = smoothstep(.35, .65, vLooks.x), tendon = vLooks.y * (1. - skin), groove = vLooks.z * (1. - skin), open = vLooks.w;
// Fibres fade out where they would be finer than a pixel, so they never shimmer while moving.
float size = max(length(fwidth(vFibre.xyz)), .001), fine = smoothstep(1.1, .35, size) * smoothstep(.5, 1., vFibre.w) * (1. - skin);
float line = (noise(vFibre.xyz) - .5) * fine * (1. - .6 * tendon);
vec3 tone = mix(vec3(.50, .495, .49), vec3(.74, .73, .715), tendon);
tone *= 1. + line * .42;
tone = mix(tone, vec3(.43, .42, .415), skin);
// Face: light stubble, eyebrows, lips and eyes. Hair follows the same strands as its shape.
vec3 face = vec3(abs(vRest.x), vRest.yz);
float head = skin * step(6.6, face.y), hair = smoothstep(.2, .8, vLit.z) * head;
float stubble = head * smoothstep(7.72, 7.45, face.y - .35 * smoothstep(.35, .62, face.x)) * smoothstep(.55, .85, face.z) * (1. - smoothstep(.1, .02, abs(face.y - 7.42)) * smoothstep(.27, .2, face.x) * step(1.3, face.z));
tone = mix(tone, tone * (.70 + .16 * noise(vRest * 60.)), stubble * .8);
float arch = 8.335 + .055 * smoothstep(.1, .44, face.x) - .085 * smoothstep(.42, .62, face.x);
float brow = head * smoothstep(1., .55, abs(face.y - arch) / mix(.062, .034, smoothstep(.2, .58, face.x)) + .25 * noise(vRest * vec3(70., 25., 25.))) * smoothstep(.10, .15, face.x) * smoothstep(.60, .52, face.x) * step(1., face.z);
tone = mix(tone, vec3(.055, .052, .05), brow * .9);
float across = vRest.x + .32 * vRest.z + .05 * sin(vRest.z * 5. + vRest.x * 3.);
float strand = noise(vec3(across * 38., vRest.z * 3., vRest.y * 2.)) * .6 + noise(vec3(across * 90., vRest.z * 5., vRest.y * 3.)) * .4;
tone = mix(tone, vec3(.052, .048, .045) * (.45 + 1.25 * strand), hair * mix(.42, 1., smoothstep(7.95, 8.75, face.y)));
float ball = step(.5, vLit.w), gaze = distance(face.xy, vec2(.293, 8.222));
tone = mix(tone, mix(mix(vec3(.02), vec3(.16, .17, .18), smoothstep(.024, .032, gaze)), vec3(.62, .61, .60), smoothstep(.066, .078, gaze)), ball);
// Close-fitting briefs, cut high so they never cover a thigh muscle. Working glutes show through them.
float hem = -.55 + .85 * abs(vRest.x), top = 1.15 - .1 * vRest.z;
float wear = smoothstep(hem - .02, hem + .02, vRest.y) * smoothstep(top + .02, top - .02, vRest.y) * step(abs(vRest.x), 2.35);
float main = smoothstep(.3, .7, vLit.x), help = smoothstep(.3, .7, vLit.y);
tone = mix(tone, vec3(.10, .103, .11), wear * (1. - .92 * max(main, help)));
vec3 red = mix(vec3(.50, .030, .022), vec3(.74, .055, .030), effort), pale = vec3(.70, .235, .17);
red *= 1. + line * .55; pale *= 1. + line * .4;
tone = mix(tone, pale, help * (1. - .55 * tendon) * .92);
tone = mix(tone, red, main * (1. - .5 * tendon));
redness = main * (1. - .5 * tendon);
// Folds are darker, and warmer where the muscle is red.
float deep = mix(.30, 1., smoothstep(.12, .92, open)) * (1. - .42 * groove);
diffuseColor.rgb = tone * mix(vec3(deep), vec3(deep * .35 + .65 * sqrt(deep), deep, deep), redness * .6);`)
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(mix(.52, .40, redness), .66, max(skin * .6, wear * (1. - redness)));\nroughnessFactor = mix(mix(roughnessFactor, .42, hair), .12, ball);")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += redness * vec3(.16, .010, .004) * (.25 + .75 * effort);");
  };
  return material;
}
