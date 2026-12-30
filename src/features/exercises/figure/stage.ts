import { AmbientLight, Box3, Color, DirectionalLight, Group, HalfFloatType, Mesh, MeshBasicMaterial, MeshDepthMaterial, NeutralToneMapping, type Object3D, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SkinnedMesh, Sphere, SphereGeometry, BackSide, Vector2, Vector3, WebGLRenderer, WebGLRenderTarget } from "three";
import { loadBody, type Body, type Muscles } from "./body";
import type { Move } from "./moves";
import { PROPS, type Prop, type PropName } from "./props";
import type { Solved } from "./rig";

const RAD = Math.PI / 180;
/** Starts and stops like a person does: no jerk at either end. */
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

/** Soft studio light from every side: a big panel above, one to the left and a dim room. */
function room() {
  const scene = new Scene();
  const wall = new Mesh(new SphereGeometry(20, 32, 16), new MeshBasicMaterial({ color: new Color(0.42, 0.42, 0.43), side: BackSide }));
  scene.add(wall);
  const panel = (w: number, h: number, at: [number, number, number], power: number, tint = 1) => {
    const mesh = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(power, power * tint, power * tint * tint) }));
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    scene.add(mesh);
  };
  panel(14, 14, [0, 12, 3], 3.2);
  panel(7, 14, [-12, 3, 7], 2.2, 0.985);
  panel(4, 14, [13, 2, -5], 2.4);
  panel(18, 8, [0, -10, 0], 0.22);
  return scene;
}

/**
 * Draws one exercise at a time into one canvas, which moves from page to page. Phones only allow a few drawing surfaces, so there is only ever one.
 */
export class Stage {
  readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(20, 1, 1, 400);
  private readonly holder = new Group();
  private readonly key = new DirectionalLight("#fffaf3", 1.9);
  private readonly rim = new DirectionalLight("#ffffff", 0.9);
  private readonly fill = new AmbientLight("#ffffff", 0.12);
  private readonly floor: FloorShadow;
  private body!: Body;
  private move!: Move;
  private ends!: [Solved, Solved];
  private props: Prop[] = [];
  private readonly made = new Map<PropName, Prop>();
  private time = 0;
  private last = 0;
  private frame = 0;
  private turn = 0;
  private spin = 0;
  private playing = true;
  private held = false;
  private shown = false;
  private moved = true;
  private closed = false;
  private width = 0;
  private height = 0;
  private readonly sharpest = Math.min(2, devicePixelRatio);
  private quality = 2;
  private first = 0;
  private settled = false;
  private slow: number[] = [];
  /** Called when the phone takes the drawing surface back, which happens after a long time in the background. */
  onLost: () => void = () => {};
  /** Called when even the simplest drawing is too slow to look smooth. */
  onSlow: () => void = () => {};

  private constructor() {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true, failIfMajorPerformanceCaveat: true });
    this.canvas = this.renderer.domElement;
    // Reading shader messages makes the phone wait for each one, so only while developing.
    this.renderer.debug.checkShaderErrors = process.env.NODE_ENV !== "production";
    this.renderer.toneMapping = NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.quality = this.sharpest;
    const maker = new PMREMGenerator(this.renderer);
    this.scene.environment = maker.fromScene(room(), 0.03).texture;
    maker.dispose();
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.radius = 5;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.07;
    Object.assign(this.key.shadow.camera, { left: -11, right: 11, top: 14, bottom: -12, near: 1, far: 70 });
    this.floor = new FloorShadow();
    this.canvas.addEventListener("webglcontextlost", () => { if (this.closed) return; this.stop(); this.onLost(); });
    this.scene.add(this.holder, this.key, this.key.target, this.rim, this.rim.target, this.fill, this.floor.plane);
  }

  static async open() {
    const loading = loadBody();
    loading.catch(() => {});
    const stage = new Stage();
    try { stage.body = await loading; } catch (error) { stage.close(); throw error; }
    // Roughly the space he fills. Working it out exactly would visit every point.
    for (const part of [stage.body.mesh, stage.body.outline]) { part.boundingSphere = new Sphere(new Vector3(0, 9, 0), 14); stage.holder.add(part); }
    return stage;
  }

  /** The phone took the drawing surface back. */
  get lost() { return this.renderer.getContext().isContextLost(); }

  /** Gives the graphics memory back. Phones allow only a few drawing surfaces, even forgotten ones. */
  close() {
    this.closed = true;
    this.stop();
    this.canvas.remove();
    this.renderer.dispose();
    if (!this.lost) this.renderer.forceContextLoss();
  }

  show(move: Move, muscles: Muscles) {
    const { rig } = this.body;
    this.move = move;
    this.ends = [rig.solve(move.poses[0]), rig.solve(move.poses[1])];
    this.body.light(muscles);
    for (const { object } of this.props) this.holder.remove(object);
    this.props = (move.props ?? []).map((name) => { const prop = this.made.get(name) ?? PROPS[name](); this.made.set(name, prop); return prop; });
    for (const { object } of this.props) this.holder.add(object);
    this.held = this.shown = false;
    this.time = this.turn = this.spin = 0;
    this.fit();
  }

  /** Prepares everything before the first picture, so the movement never starts with a stutter. */
  async warm() {
    await Promise.all([this.renderer.compileAsync(this.scene, this.camera), this.floor.warm(this.renderer, this.scene, this.body.outline)]);
    if (this.closed) return;
    this.draw();
  }

  /** Dark pages get a dimmer room and stronger edge light, so the figure stands out from the background. */
  theme(dark: boolean) {
    this.scene.environmentIntensity = dark ? 0.46 : 0.95;
    this.key.intensity = dark ? 1.7 : 1.9;
    this.rim.intensity = dark ? 3.2 : 0.9;
    this.floor.strength = dark ? 0.75 : 0.42;
    this.body.uniforms.night.value = dark ? 1 : 0;
    if (this.shown) this.draw();
  }

  size(width: number, height: number) {
    if (!width || !height || (width === this.width && height === this.height)) return;
    [this.width, this.height] = [width, height];
    this.renderer.setPixelRatio(this.quality);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    if (this.move) this.fit();
    if (this.shown) this.draw();
  }

  play(on: boolean) {
    this.playing = on;
    if (on) this.start();
  }
  start() {
    if (this.frame || !this.move) return;
    this.last = 0;
    const step = (now: number) => {
      this.frame = requestAnimationFrame(step);
      const gap = this.last ? now - this.last : 0;
      this.last = now;
      // Before drawing, because changing the sharpness wipes the picture.
      if (gap) this.watch(gap);
      if (!this.frame) return;
      // After a pause in drawing, carry on from the same place instead of jumping.
      this.advance(Math.min(gap, 50) / 1000);
      if (!this.playing && Math.abs(this.spin) < 0.01) this.stop();
    };
    this.frame = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** Turns the figure by hand. `speed` carries on after the finger lifts. */
  rotate(degrees: number, speed = 0) {
    this.turn += degrees;
    this.spin = speed;
    this.aim();
    // One picture per screen refresh, however many touches arrive in between.
    this.start();
  }

  /** A finger rests on the figure, which stops a glide. Says whether there was one to stop. */
  hold() {
    const gliding = this.spin !== 0;
    this.spin = 0;
    this.held = true;
    return gliding;
  }
  letGo(speed = 0) {
    this.held = false;
    if (speed) this.rotate(0, Math.max(-900, Math.min(900, speed)));
  }

  /** Moves to an exact moment, for still pictures and tests. */
  seek(seconds: number) {
    this.time = seconds;
    this.pose(seconds);
    this.draw();
  }
  get length() { return this.move.tempo.reduce((sum, part) => sum + part, 0); }

  private advance(seconds: number) {
    if (this.playing) {
      this.time += seconds;
      this.pose(this.time);
    }
    if (this.spin) {
      this.turn += this.spin * seconds;
      this.spin *= Math.exp(-seconds * 4.5);
      if (Math.abs(this.spin) < 2) this.spin = 0;
      this.aim();
    }
    this.draw();
  }

  private pose(seconds: number) {
    const [out, hold, back, rest] = this.move.tempo;
    let t = seconds % (out + hold + back + rest);
    let part: number;
    let effort: number;
    if (t < out) { part = ease(t / out); effort = 0.35 * part; }
    else if ((t -= out) < hold) { part = 1; effort = 0.35 + 0.45 * ease(t / hold); }
    else if ((t -= hold) < back) { part = 1 - ease(t / back); effort = 0.8 + 0.2 * Math.sin((t / back) * Math.PI); }
    else { part = 0; effort = 0.8 * (1 - ease(Math.min(1, (t - back) / Math.max(0.3, rest)))); }
    // Joints bend at an even rate, so the hips must start slowly.
    const most = (this.move.bend ?? 0) * RAD;
    const travel = most ? (1 - Math.cos(part * most)) / (1 - Math.cos(most)) : part;
    const { rig } = this.body;
    const pose = { ...rig.tween(this.move.poses, this.ends, travel) };
    // Breathing keeps the figure alive while it holds still.
    pose.sp = (pose.sp ?? 0) - 0.7 * Math.sin(seconds * 1.7);
    const solved = rig.solve(pose);
    this.body.pose(solved);
    for (const prop of this.props) prop.place(solved);
    this.body.uniforms.effort.value = effort;
    this.moved = true;
  }

  /** Stands the camera where the whole movement fits, so it never has to follow the figure. */
  private fit() {
    const { rig } = this.body;
    const points = [0, 0.5, 1].flatMap((t) => {
      const solved = rig.solve(rig.tween(this.move.poses, this.ends, t));
      const top = solved.pos.head!.clone().add(new Vector3(0, 2.05, 0.2).applyQuaternion(solved.rot.head!));
      const held = this.props.flatMap(({ object, place }) => {
        place(solved);
        const { min, max } = new Box3().setFromObject(object);
        return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
      });
      return [top, ...held, ...Object.values(solved.pos), solved.sole.L, solved.sole.R, ...(["L", "R"] as const).map((side) => solved.palm[side].clone().add(new Vector3(0, 0, 1.3)))];
    });
    const low = Math.min(...points.map((point) => point.y));
    points.push(...[-2.6, 2.6].flatMap((x) => [-1.5, 2.2].map((z) => new Vector3(x, Math.min(low, 0) - 0.2, z))));
    // The widest view while turning decides the distance, so turning never zooms or cuts anything off.
    const centre = new Vector3();
    const [xs, ys, zs] = [points.map((p) => p.x), points.map((p) => p.y), points.map((p) => p.z)];
    centre.set((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2);
    const wide = Math.max(...points.map((p) => Math.hypot(p.x - centre.x, p.z - centre.z))) + 0.5;
    const tall = (Math.max(...ys) - Math.min(...ys)) / 2 + 0.55;
    const slope = Math.tan((this.camera.fov / 2) * RAD);
    this.distance = Math.max(tall / slope, wide / slope / this.camera.aspect) + wide * 0.35;
    this.centre.copy(centre);
    this.camera.updateProjectionMatrix();
    this.pose(this.time);
    this.aim();
  }
  private readonly shape = new Vector2();
  private distance = 60;
  private readonly centre = new Vector3();

  private aim() {
    // How much of the figure one point on the screen covers. Lines are drawn to suit it.
    this.body.uniforms.pixel.value = (2 * this.distance * Math.tan((this.camera.fov / 2) * RAD)) / Math.max(1, this.renderer.getSize(this.shape).y);
    const [around, above] = this.move.camera;
    const [yaw, lift] = [(around - this.turn) * RAD, above * RAD];
    this.camera.position.set(Math.sin(yaw) * Math.cos(lift), Math.sin(lift), Math.cos(yaw) * Math.cos(lift)).multiplyScalar(this.distance).add(this.centre);
    this.camera.lookAt(this.centre);
    // The lights turn with the camera, so every side is lit equally well.
    const from = (light: DirectionalLight, angle: number, height: number) => { light.position.set(Math.sin(yaw + angle * RAD) * 22, height, Math.cos(yaw + angle * RAD) * 22).add(this.centre); light.target.position.copy(this.centre); };
    from(this.key, -48, 24);
    from(this.rim, 152, 12);
    this.scene.environmentRotation.y = yaw;
    this.canvas.dataset.turn = this.turn.toFixed(1);
  }

  private draw() {
    if (!this.move) return;
    // Turning alone doesn't change the shadow on the floor.
    if (this.moved) this.floor.update(this.renderer, this.scene, this.holder, this.body.mesh);
    this.moved = false;
    this.shown = true;
    this.renderer.render(this.scene, this.camera);
  }

  /** Lowers sharpness, then shadows, then gives up, on phones that can't keep up. Smooth matters more than sharp. */
  private watch(gap: number) {
    // Never during a drag, where a change would be felt.
    if (this.settled || this.held) { this.slow.length = 0; return; }
    this.slow.push(gap);
    const lasted = this.slow.reduce((sum, one) => sum + one, 0);
    if (this.slow.length < 8 || (this.slow.length < 45 && lasted < 1500)) return;
    const middle = this.slow.sort((a, b) => a - b)[this.slow.length >> 1]!;
    this.slow = [];
    if (middle < 21) return;
    if (middle > 120) return this.onSlow();
    this.first ||= middle;
    if (this.quality > 1.25) return this.sharpen(Math.max(1.25, this.quality - 0.5));
    if (this.renderer.shadowMap.autoUpdate) return this.shade(false);
    if (middle > 55) return this.onSlow();
    // Battery savers limit every page to 30 pictures a second. Drawing less didn't help, so bring the quality back.
    this.settled = true;
    if (middle > this.first * 0.85) { this.shade(true); this.sharpen(this.sharpest); }
  }
  /** Skips the shadow pass. Removing the shadow from the light instead would rebuild every material mid-movement. */
  private shade(on: boolean) {
    this.key.shadow.intensity = on ? 1 : 0;
    this.renderer.shadowMap.autoUpdate = on;
  }
  private sharpen(quality: number) {
    this.quality = quality;
    const { x, y } = this.renderer.getSize(new Vector2());
    this.renderer.setPixelRatio(quality);
    this.renderer.setSize(x, y, false);
  }
}

/** A soft shadow under whatever touches the floor. The figure is drawn from below, then blurred. */
class FloorShadow {
  readonly plane: Mesh<PlaneGeometry, ShaderMaterial>;
  set strength(value: number) { this.plane.material.uniforms.strength!.value = value; }
  private readonly camera = new OrthographicCamera(-9, 9, 9, -9, 0, 5);
  private readonly targets = [0, 1].map(() => new WebGLRenderTarget(192, 192, { type: HalfFloatType }));
  private readonly depth = new ShaderMaterial({
    vertexShader: "#include <common>\n#include <skinning_pars_vertex>\nvarying float high;\nvoid main() {\n#include <skinbase_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nvec4 world = modelMatrix * vec4(transformed, 1.);\nhigh = world.y;\ngl_Position = projectionMatrix * viewMatrix * world;\n}",
    fragmentShader: "varying float high;\nvoid main() { float near = clamp(1. - high / 4.2, 0., 1.); gl_FragColor = vec4(near * near); }", side: 2,
  });
  private readonly blur = new ShaderMaterial({
    uniforms: { map: { value: null }, step: { value: new Vector2() } }, depthTest: false,
    vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy * 2., 0., 1.); }",
    fragmentShader: "uniform sampler2D map; uniform vec2 step; varying vec2 at; void main() { float sum = 0., total = 0.; for (int i = -7; i <= 7; i++) { float w = exp(-float(i * i) / 22.); sum += texture2D(map, at + step * float(i)).r * w; total += w; } gl_FragColor = vec4(sum / total); }",
  });
  private readonly quad = new Mesh(new PlaneGeometry(1, 1), this.blur);
  private readonly flat = new Scene();

  constructor() {
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(0, 0, 0);
    this.camera.lookAt(0, 1, 0);
    this.quad.frustumCulled = false;
    this.flat.add(this.quad);
    this.plane = new Mesh(new PlaneGeometry(18, 18), new ShaderMaterial({
      uniforms: { map: { value: this.targets[0]!.texture }, strength: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform sampler2D map; uniform float strength; varying vec2 at; void main() { float edge = smoothstep(.5, .36, distance(at, vec2(.5))); gl_FragColor = vec4(0., 0., 0., texture2D(map, vec2(at.x, 1. - at.y)).r * strength * edge); }",
    }));
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.position.y = 0.01;
  }

  /** Builds the drawing programs in the background: for the body and for props, in this shadow and in the renderer's own ones. */
  async warm(renderer: WebGLRenderer, scene: Scene, body: SkinnedMesh) {
    const [floor, cast] = [new Scene(), new Group()];
    for (const [group, material] of [[floor, this.depth], [cast, new MeshDepthMaterial({ side: BackSide })]] as const) {
      const twin = new SkinnedMesh(body.geometry, material);
      twin.bind(body.skeleton, body.bindMatrix);
      group.add(twin, new Mesh(this.quad.geometry, material));
    }
    floor.add(new Mesh(this.quad.geometry, this.blur));
    renderer.setRenderTarget(this.targets[0]!);
    const done = [renderer.compileAsync(floor, this.camera), renderer.compileAsync(cast, this.camera, scene)];
    renderer.setRenderTarget(null);
    await Promise.all(done);
  }

  update(renderer: WebGLRenderer, scene: Scene, figure: Group, detailed: Object3D) {
    const shadows = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    const environment = scene.environment;
    const alone = this.alone;
    scene.environment = null;
    alone.overrideMaterial = this.depth;
    const parent = figure.parent!;
    detailed.visible = false;
    alone.add(figure);
    renderer.setRenderTarget(this.targets[0]!);
    renderer.clear();
    renderer.render(alone, this.camera);
    parent.add(figure);
    detailed.visible = true;
    for (const [from, to, x, y] of [[0, 1, 1, 0], [1, 0, 0, 1], [0, 1, 0.5, 0], [1, 0, 0, 0.5]] as const) {
      this.blur.uniforms.map!.value = this.targets[from]!.texture;
      this.blur.uniforms.step!.value.set((x * 1.6) / 192, (y * 1.6) / 192);
      renderer.setRenderTarget(this.targets[to]!);
      renderer.render(this.flat, this.camera);
    }
    renderer.setRenderTarget(null);
    scene.environment = environment;
    renderer.shadowMap.autoUpdate = shadows;
  }
  private readonly alone = new Scene();
}
