import { BufferAttribute, BufferGeometry, ShaderMaterial, Vector3, Vector4, type IUniform } from "three";

/**
 * The figure's surface for phones. It copies the look of `surface` in `body.ts`, for a fraction of the work.
 * On a phone a triangle is only a few pixels wide, so light and colour are worked out once per point. Each pixel only draws the lines.
 */
export type Lamps = { key: IUniform<Vector3>; rim: IUniform<Vector3>; side: IUniform<Vector3>; power: IUniform<Vector4> };
export const lamps = (): Lamps => ({ key: { value: new Vector3() }, rim: { value: new Vector3() }, side: { value: new Vector3() }, power: { value: new Vector4() } });

const vertexShader = `
#include <common>
#include <skinning_pars_vertex>
attribute vec4 fibre, looks, lit;
attribute vec2 edge;
uniform highp float reach, night;
uniform highp vec3 key, rim, side;
uniform highp vec4 power; // key, rim, side, sky
varying highp vec4 vFibre;
varying highp vec4 vRest; // place at rest, shade in the folds
varying mediump vec4 vPart; // skin, tendon, working, helping
varying mediump vec4 vShade; // light, shine, slow change over the body, plain colour
varying mediump vec3 vEdge; // muscle edges, grooves
#ifdef HEAD
varying mediump vec2 vHead; // hair, eyes
#endif
float gloss(vec3 n, vec3 v, vec3 l, float power) {
  vec3 h = normalize(l + v);
  float d = pow2(max(dot(n, h), 0.)) * -.9375 + 1., f = .04 + .96 * pow(1. - clamp(dot(v, h), 0., 1.), 5.);
  return f * .0625 / (PI * d * d) * .9 * max(dot(n, l), 0.) * power;
}
void main() {
  #include <beginnormal_vertex>
  #include <begin_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  gl_Position = projectionMatrix * viewMatrix * vec4(transformed, 1.);
  vec3 p = position, n = normalize(objectNormal), v = normalize(cameraPosition - transformed);
  float skin = smoothstep(.35, .65, looks.x), tendon = looks.y * (1. - skin);
  float drift = .5 + .25 * (sin(p.x * 5.1 + 2.3 * sin(p.y * 1.9)) + sin(p.z * 4.7 + p.y * 3.1));
  // Skin deepens from the wrists and ankles to the tips.
  float far = max(smoothstep(4.95, 5.8, abs(p.x)), smoothstep(-.1, 2., p.z) * step(p.y, -6.9)) * step(p.y, 6.);
  float tone = mix(.83, .91, tendon) * (1. - .28 * smoothstep(1.9, 2.8, abs(p.x)) * step(0., p.y));
  float bare = .72 * mix(p.y > 6. ? mix(.91, 1., night) : mix(1., .62, max(1. - smoothstep(-7.75, -7.2, p.y), step(0., p.y) * smoothstep(4.6, 5.15, abs(p.x)))), .13, far * .75);
  float light = power.w * mix(.37, 1., .5 + .5 * n.y) + .12 + power.x * max(dot(n, key), 0.) + power.y * max(dot(n, rim), 0.) + power.z * max(dot(n, side), 0.);
  // The outline of every form falls into shade, as a pencil would draw it.
  float turned = pow(1. - saturate(dot(n, v)), 2.2) * (1. - .55 * lit.w);
  light *= RECIPROCAL_PI * mix(1., .42, turned * mix(1., .55, night));
  vFibre = fibre;
  vRest = vec4(p, mix(.28, 1., smoothstep(.06, .76, looks.w)));
  vPart = vec4(skin, tendon, lit.xy);
  vShade = vec4(light, gloss(n, v, key, power.x) + gloss(n, v, rim, power.y), drift, mix(tone, bare, skin));
  vEdge = vec3(edge * reach, 1. - .8 * looks.z * mix(.35, 1., skin));
  #ifdef HEAD
  vHead = vec2(lit.z * skin, lit.w);
  #endif
}`;

const fragmentShader = `
precision mediump float;
uniform highp float pixel;
uniform float effort;
varying highp vec4 vFibre;
varying highp vec4 vRest;
varying vec4 vPart;
varying vec4 vShade;
varying vec3 vEdge;
#ifdef HEAD
varying vec2 vHead;
highp float spot(highp vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
highp float noise(highp vec3 x) {
  highp vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(spot(i), spot(i + vec3(1,0,0)), f.x), mix(spot(i + vec3(0,1,0)), spot(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(spot(i + vec3(0,0,1)), spot(i + vec3(1,0,1)), f.x), mix(spot(i + vec3(0,1,1)), spot(i + vec3(1,1,1)), f.x), f.y), f.z);
}
#else
highp float spot(highp vec2 p) { p = fract(p * vec2(.3183099, .3678794) + .1) * 17.; return fract(p.x * p.y * (p.x + p.y)); }
#endif
void main() {
  float skin = vPart.x, tendon = vPart.y, drift = vShade.z, flesh = 1. - skin, redness = 0., wear = 0.;
  vec3 tone = vShade.w * vec3(1., 1., .994);
  // Distance to the edge of this muscle. One of the two values changes sign exactly on the edge.
  highp vec2 gap = abs(vEdge.xy), blur = fwidth(vEdge.xy);
  highp float wide = max(.007, pixel * .32) * (.45 + 1.1 * drift);
  highp vec2 crossing = 1. - smoothstep(vec2(wide) * .4, vec2(wide) * 1.3 + blur, gap);
  float seam = max(crossing.x, crossing.y) * (.55 + .45 * smoothstep(.25, .6, drift)) * (1. - .85 * smoothstep(0., .25, skin)) * (1. - .75 * smoothstep(.75, 1., tendon));
#ifdef HEAD
  // Measured on the head before it was sized to the body, so the size is taken out first.
  highp vec3 full = vec3(vRest.x / .93, 6.6 + (vRest.y + .13 - 6.6) / .93, .6 + (vRest.z - .6) / .93);
  highp vec3 face = vec3(abs(full.x), full.yz);
  float hair = smoothstep(.2, .8, vHead.x);
  float stubble = skin * (1. - smoothstep(7.5, 7.8, face.y - .3 * smoothstep(.35, .62, face.x))) * smoothstep(.55, .85, face.z) * (1. - (1. - smoothstep(.02, .1, abs(face.y - 7.47))) * (1. - smoothstep(.2, .27, face.x)) * step(1.3, face.z));
  tone *= mix(1., .78, stubble * .42);
  highp float arch = 8.325 + .035 * smoothstep(.1, .44, face.x) - .06 * smoothstep(.42, .62, face.x);
  float brow = skin * (1. - smoothstep(.55, 1., abs(face.y - arch) / mix(.054, .036, smoothstep(.2, .58, face.x)) + .12)) * smoothstep(.10, .15, face.x) * (1. - smoothstep(.52, .60, face.x)) * step(1., face.z);
  tone = mix(tone, vec3(.055, .052, .05), brow * .82);
  highp float across = full.x + .32 * full.z + .05 * sin(full.z * 5. + full.x * 3.);
  float strand = noise(vec3(across * 38., full.z * 3., full.y * 2.)) * .6 + .2;
  tone = mix(tone, vec3(.052, .048, .045) * (.45 + 1.25 * strand), hair * mix(.36, .94, smoothstep(7.95, 8.75, face.y)));
  float gaze = distance(face.xy, vec2(.293, 8.222));
  tone = mix(tone, mix(mix(vec3(.02), vec3(.16, .17, .18), smoothstep(.024, .032, gaze)), vec3(.62, .61, .60), smoothstep(.066, .078, gaze)), step(.5, vHead.y));
  tone = mix(tone, vec3(.05), seam * .55) * vEdge.z;
#else
  highp float inside = min(gap.x, gap.y);
  float rimward = (1. - smoothstep(0., .20, inside)) * flesh;
  // Pen strokes along the fibres. Fibre x counts across them and y runs along them. Each stroke starts, swells and stops on its own.
  highp float across = vFibre.x * min(.62, .036 / (pixel * 3.)) + (drift - .5) * .3;
  highp float span = max(length(vec2(dFdx(across), dFdy(across))), 1e-4), row = floor(floor(across) * 7.31 + vFibre.z), run = vFibre.y * 1.5, at = floor(run), f = run - at;
  float swell = mix(spot(vec2(row, at)), spot(vec2(row, at + 1.)), f * f * (3. - 2. * f));
  highp float nib = max(min(.26 * mix(.24, 1., rimward) * smoothstep(.25, .85, swell + .22 * rimward + .06), span * 1.1), 1e-4), drawn = max(nib, span * .6);
  float stroke = (1. - smoothstep(drawn - span * .5, drawn + span * .5, abs(fract(across) - .5))) * min(1., nib / drawn) * (1. - smoothstep(.36, .62, span)) * smoothstep(.5, 1., vFibre.w) * flesh;
  // Grey sports shorts, thin enough to show the muscles working under them.
  highp float hem = -1.02 + .16 * abs(vRest.x), top = 1.72 - .12 * vRest.z, cut = max(.008, pixel * .5);
  wear = smoothstep(hem - cut, hem + cut, vRest.y) * (1. - smoothstep(top - cut, top + cut, vRest.y)) * step(abs(vRest.x), 2.45);
  float band = wear * max(1. - smoothstep(hem + .045 - cut, hem + .045 + cut, vRest.y), smoothstep(top - .10 - cut, top - .10 + cut, vRest.y));
  float full = 1. - .8 * tendon, main = smoothstep(.3, .7, vPart.z) * full, help = smoothstep(.3, .7, vPart.w);
  float glow = smoothstep(.02, .42, inside) * (.55 + .7 * drift);
  vec3 red = mix(vec3(.16, .010, .006), vec3(.54, .062, .042), smoothstep(0., .55, glow));
  red = mix(red, mix(vec3(.72, .14, .10), vec3(.86, .205, .155), effort), smoothstep(.5, 1.25, glow));
  tone = mix(tone, mix(vec3(.42, .13, .10), vec3(.84, .44, .37), glow), help * full);
  tone = mix(tone, red, main);
  redness = main;
  vec3 ink = mix(vec3(.085), vec3(.09, .006, .004), max(redness, help * .6));
  tone *= 1. - .5 * rimward * (1. - .6 * redness);
  tone = mix(tone, ink, stroke * mix(.34, .66, redness) * (1. - .45 * wear) * (1. - .35 * tendon));
  tone = mix(tone, ink * .6, seam * .55 * (1. - .35 * wear)) * vEdge.z;
  tone = mix(tone, tone * .52 + vec3(.060, .061, .063), wear);
  tone = mix(tone, vec3(.075), band * .55);
#endif
  // Folds are darker, and warmer where the muscle is red.
  // Smoothed triangle edges can push a value just past its range.
  float deep = max(vRest.w, 0.);
  tone *= mix(vec3(deep), vec3(deep * .35 + .65 * sqrt(deep), deep, deep), redness * .6);
  gl_FragColor = vec4(max(tone * vShade.x + vShade.y + redness * (1. - .5 * wear) * vec3(.10, .008, .003) * (.25 + .75 * effort), 0.), 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/** One for the body and one for the head, so the body never pays for the face. */
export const leanSurface = (uniforms: Record<string, IUniform>) => [{}, { HEAD: "" }].map((defines) => new ShaderMaterial({ uniforms, defines, vertexShader, fragmentShader }));

/** Keeps only the points these triangles use, in the order they are drawn, with the head's triangles last. */
export function compact(full: BufferGeometry, triangles: Uint32Array) {
  const [place, looks] = [full.getAttribute("position"), full.getAttribute("looks")];
  const parts: [number[], number[]] = [[], []];
  for (let t = 0; t < triangles.length; t += 3) {
    const corners = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
    parts[corners.every((i) => place.getY(i) > 6.5 && looks.getX(i) > 0.9) ? 1 : 0].push(...corners);
  }
  const from: number[] = [];
  const to = new Map<number, number>();
  const index = Uint16Array.from([...parts[0], ...parts[1]], (i) => {
    if (!to.has(i)) { to.set(i, from.length); from.push(i); }
    return to.get(i)!;
  });
  if (from.length > 65535) throw new Error("Too many points for a phone");
  const small = new BufferGeometry();
  small.setIndex(new BufferAttribute(index, 1));
  small.addGroup(0, parts[0].length, 0);
  small.addGroup(parts[0].length, parts[1].length, 1);
  for (const [name, { array, itemSize, normalized }] of Object.entries(full.attributes)) {
    const kept = new (array.constructor as new (length: number) => typeof array)(from.length * itemSize);
    from.forEach((i, at) => { for (let k = 0; k < itemSize; k++) kept[at * itemSize + k] = array[i * itemSize + k]!; });
    small.setAttribute(name, new BufferAttribute(kept, itemSize, normalized));
  }
  return small;
}
