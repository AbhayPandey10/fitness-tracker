import { Box3, DataTexture, DirectionalLight, Group, HemisphereLight, LinearFilter, Mesh, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry, RedFormat, Scene, ShaderMaterial, Sphere, Vector2, Vector3, WebGLRenderer } from "three";
import { loadBody, type Body, type Muscles } from "./body";
import type { Move } from "./moves";
import { make, type Prop } from "./props";
import { flip, type Pose, type Solved } from "./rig";

const RAD = Math.PI / 180;
/** Starts and stops like a person does: no jerk at either end. */
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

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
  private readonly side = new DirectionalLight("#fffdf9", 0.6);
  private readonly sky = new HemisphereLight("#ffffff", "#a4a4a6", 1.6);
  private readonly floor = new FloorShadow();
  /** Phones get fewer triangles and no shadows from one body part on another. Their screens are too small to miss either. */
  private readonly phone = matchMedia("(pointer: coarse)").matches;
  private body!: Body;
  private move!: Move;
  private poses!: [Pose, Pose];
  private ends!: [Solved, Solved];
  private props: Prop[] = [];
  private readonly made = new Map<string, Prop>();
  private time = 0;
  private last = 0;
  private frame = 0;
  private turn = 0;
  private spin = 0;
  private playing = true;
  private held = false;
  private shown = false;
  private closed = false;
  private width = 0;
  private height = 0;
  private readonly sharpest = Math.min(this.phone ? 1.5 : 2, devicePixelRatio);
  private quality = 2;
  private first = 0;
  private settled = false;
  private slow: number[] = [];
  private readonly sent: { mark: WebGLSync; at: number }[] = [];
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
    this.renderer.shadowMap.enabled = !this.phone;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.quality = this.sharpest;
    this.key.castShadow = !this.phone;
    this.key.shadow.mapSize.set(1024, 1024);
    this.key.shadow.radius = 5;
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.07;
    Object.assign(this.key.shadow.camera, { left: -11, right: 11, top: 14, bottom: -12, near: 1, far: 70 });
    this.canvas.addEventListener("webglcontextlost", () => { if (this.closed) return; this.stop(); this.onLost(); });
    this.scene.add(this.holder, this.key, this.key.target, this.rim, this.rim.target, this.side, this.side.target, this.sky, this.floor.plane);
  }

  static async open() {
    const stage = new Stage();
    const loading = loadBody(stage.phone);
    try { stage.body = await loading; } catch (error) { stage.close(); throw error; }
    // Roughly the space he fills. Working it out exactly would visit every point.
    for (const part of [stage.body.mesh, stage.body.outline]) if (part) { part.boundingSphere = new Sphere(new Vector3(0, 9, 0), 14); stage.holder.add(part); }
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
    const [first, second = first] = move.poses;
    this.poses = [first, second];
    this.ends = [rig.solve(first), rig.solve(second)];
    this.body.light(muscles);
    for (const { object } of this.props) this.holder.remove(object);
    this.props = (move.props ?? []).map((thing) => { const key = JSON.stringify(thing); const prop = this.made.get(key) ?? make(thing); this.made.set(key, prop); return prop; });
    for (const { object } of this.props) this.holder.add(object);
    this.held = this.shown = false;
    this.time = this.turn = this.spin = 0;
    this.fit();
  }

  /** Prepares everything before the first picture, so the movement never starts with a stutter. */
  async warm() {
    await this.renderer.compileAsync(this.scene, this.camera);
    if (this.closed || this.lost) return;
    // A phone that can't build the surface would show an empty floor, so say so and let the strip take over.
    const gl = this.renderer.getContext();
    if (this.renderer.info.programs?.some(({ program }) => !gl.getProgramParameter(program as WebGLProgram, gl.LINK_STATUS))) throw new Error("The surface could not be built");
    this.draw();
  }

  /** Dark pages get a dimmer room and stronger edge light, so the figure stands out from the background. */
  theme(dark: boolean) {
    this.sky.intensity = dark ? 1.02 : 2.6;
    this.side.intensity = dark ? 0.35 : 0.7;
    this.key.intensity = dark ? 1.7 : 1.9;
    this.rim.intensity = dark ? 3.2 : 0.9;
    this.floor.strength = dark ? 0.75 : 0.42;
    this.body.uniforms.night.value = dark ? 1 : 0;
    this.body.lamps.power.value.set(this.key.intensity, this.rim.intensity, this.side.intensity, this.sky.intensity);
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
      if (this.behind(now)) return;
      const gap = this.last ? now - this.last : 0;
      this.last = now;
      // Before drawing, because changing the sharpness wipes the picture.
      if (gap) this.watch(gap);
      if (!this.frame) return;
      // After a pause in drawing, carry on from the same place instead of jumping.
      this.advance(Math.min(gap, 50) / 1000);
      this.mark(now);
      if (!this.playing && Math.abs(this.spin) < 0.01) this.stop();
    };
    this.frame = requestAnimationFrame(step);
  }
  stop() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  /** True while two pictures wait for the graphics chip. Sending more only builds a queue, and the figure falls behind the finger. */
  private behind(now: number) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    // A mark that never comes back must not freeze the figure.
    while (this.sent[0] && (now - this.sent[0].at > 500 || gl.getSyncParameter(this.sent[0].mark, gl.SYNC_STATUS) === gl.SIGNALED)) gl.deleteSync(this.sent.shift()!.mark);
    return this.sent.length > 1;
  }
  private mark(now: number) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (mark) this.sent.push({ mark, at: now });
    gl.flush();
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
  get length() { return this.move.tempo?.reduce((sum, part) => sum + part, 0) ?? 4; }
  /** When the second pose is reached and held, or the start for exercises that hold still. */
  get peak() { const [out, hold] = this.move.tempo ?? [0, 0]; return out + hold; }

  /** The body part of the way from the first pose to the second. */
  private at(part: number) { return this.body.rig.tween(this.poses, this.ends, part, this.move.tempo ? this.move : undefined); }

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
    const [out, hold, back, rest] = this.move.tempo ?? [0, 0, 0, 0];
    let t = seconds % this.length;
    let part: number;
    let effort: number;
    if (!this.move.tempo) { part = 0; effort = 0.7 + 0.1 * Math.sin(seconds * 1.7); }
    else if (t < out) { part = ease(t / out); effort = 0.35 * part; }
    else if ((t -= out) < hold) { part = 1; effort = 0.35 + 0.45 * ease(t / hold); }
    else if ((t -= hold) < back) { part = 1 - ease(t / back); effort = 0.8 + 0.2 * Math.sin((t / back) * Math.PI); }
    else { part = 0; effort = 0.8 * (1 - ease(Math.min(1, (t - back) / Math.max(0.3, rest)))); }
    // Joints bend at an even rate, so the hips must start slowly.
    const most = ((this.move.tempo && this.move.bend) ?? 0) * RAD;
    const travel = most ? (1 - Math.cos(part * most)) / (1 - Math.cos(most)) : part;
    const { rig } = this.body;
    const pose = { ...this.at(travel) };
    // Breathing keeps the figure alive while it holds still.
    pose.sp = (pose.sp ?? 0) - 0.7 * Math.sin(seconds * 1.7);
    const mirrored = this.move.swap && Math.floor(seconds / this.length) % 2 === 1;
    const solved = mirrored ? flip(rig.solve(pose)) : rig.solve(pose);
    this.body.pose(solved);
    for (const prop of this.props) prop.place?.(solved);
    this.body.uniforms.effort.value = effort;
    this.floor.update(solved, this.props);
  }

  /** Stands the camera where the whole movement fits, so it never has to follow the figure. */
  private fit() {
    const { rig } = this.body;
    const corners: Vector3[] = [];
    const low: Vector3[] = [];
    const points = [0, 0.5, 1].flatMap((t) => {
      const solved = rig.solve(this.at(t));
      low.push(...Object.values(solved.pos).filter(({ y }) => y < 3));
      const top = solved.pos.head!.clone().add(new Vector3(0, 2.05, 0.2).applyQuaternion(solved.rot.head!));
      const held = this.props.flatMap(({ object, frame = object, place, shade }) => {
        place?.(solved);
        low.push(...shade.map(([at]) => at.clone().applyQuaternion(object.quaternion).add(object.position)).filter(({ y }) => y < 3));
        if (!frame) return [];
        const { min, max } = new Box3().setFromObject(frame);
        const box = [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) => new Vector3(x, y, z))));
        corners.push(...box);
        return box;
      });
      return [top, ...held, ...Object.values(solved.pos), solved.sole.L, solved.sole.R, ...(["L", "R"] as const).map((side) => solved.palm[side].clone().add(new Vector3(0, 0, 1.3)))];
    });
    this.floor.cover(low);
    const lowest = Math.min(...points.map((point) => point.y));
    points.push(...[-2.6, 2.6].flatMap((x) => [-1.5, 2.2].map((z) => new Vector3(x, Math.min(lowest, 0) - 0.2, z))));
    // The widest view while turning decides the distance, so turning never zooms or cuts anything off.
    const centre = new Vector3();
    const [xs, ys, zs] = [points.map((p) => p.x), points.map((p) => p.y), points.map((p) => p.z)];
    centre.set((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2, (Math.min(...zs) + Math.max(...zs)) / 2);
    const wide = Math.max(...points.map((p) => Math.hypot(p.x - centre.x, p.z - centre.z))) + 0.5;
    const tall = (Math.max(...ys) - Math.min(...ys)) / 2 + 0.55;
    const slope = Math.tan((this.camera.fov / 2) * RAD);
    this.distance = Math.max(tall / slope, wide / slope / this.camera.aspect) + wide * 0.35;
    // Tall things far from the middle look bigger when they turn towards the camera.
    for (const { x, y, z } of corners) this.distance = Math.max(this.distance, (Math.abs(y - centre.y) + 0.4) / slope + Math.hypot(x - centre.x, z - centre.z));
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
    from(this.side, -75, 5);
    for (const name of ["key", "rim", "side"] as const) this.body.lamps[name].value.copy(this[name].position).sub(this.centre).normalize();
    this.canvas.dataset.turn = this.turn.toFixed(1);
  }

  private draw() {
    if (!this.move) return;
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
    if (!this.phone && this.renderer.shadowMap.autoUpdate) return this.shade(false);
    if (middle > 55) return this.onSlow();
    // Battery savers limit every page to 30 pictures a second. If drawing less changed nothing at just that rate, bring the quality back.
    this.settled = true;
    if ([this.first, middle].every((gap) => gap > 30 && gap < 37)) { if (!this.phone) this.shade(true); this.sharpen(this.sharpest); }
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

/** What can shade the floor: a bone on each side, or in the middle, and how wide the body is there. */
const BLOBS: [string, number][] = [["foot", 0.5], ["lowerleg02", 0.55], ["lowerleg01", 0.7], ["upperleg02", 0.85], ["upperleg01", 1], ["wrist", 0.4], ["finger3-1", 0.4], ["lowerarm01", 0.5], ["upperarm01", 0.8]];
const MIDDLE: [string, number][] = [["root", 1.3], ["spine03", 1.4], ["spine01", 1.4], ["head", 0.9]];
const GRID = 64;
const SPAN = 18;

/** A soft shadow under whatever is near the floor. It is so soft that a tiny grid of blobs is enough, which costs a phone almost nothing. */
class FloorShadow {
  readonly plane: Mesh<PlaneGeometry, ShaderMaterial>;
  set strength(value: number) { this.plane.material.uniforms.strength!.value = value; }
  private readonly light = new Float32Array(GRID * GRID);
  private readonly map = new DataTexture(new Uint8Array(GRID * GRID), GRID, GRID, RedFormat);
  private readonly across = new Float32Array(GRID);
  private readonly spot = new Vector3();
  private span = SPAN;

  constructor() {
    this.map.minFilter = this.map.magFilter = LinearFilter;
    this.plane = new Mesh(new PlaneGeometry(SPAN, SPAN), new ShaderMaterial({
      uniforms: { map: { value: this.map }, strength: { value: 0 } }, transparent: true, depthWrite: false,
      vertexShader: "varying vec2 at; void main() { at = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
      fragmentShader: "uniform sampler2D map; uniform float strength; varying vec2 at; void main() { gl_FragColor = vec4(0., 0., 0., texture2D(map, at).r * strength); }",
    }));
    this.plane.rotation.x = -Math.PI / 2;
    this.plane.position.y = 0.01;
  }

  /** Moves and widens to hold everything near the floor. Long lying poses reach further than standing ones. */
  cover(points: Vector3[]) {
    const [x, z] = (["x", "z"] as const).map((axis) => {
      const all = points.map((point) => point[axis]);
      const [least, most] = [Math.min(0, ...all), Math.max(0, ...all)];
      return Math.max(-least, most) < 7.5 ? { middle: 0, half: 0 } : { middle: (least + most) / 2, half: (most - least) / 2 };
    }) as [{ middle: number; half: number }, { middle: number; half: number }];
    this.span = Math.max(SPAN, 2 * (Math.max(x.half, z.half) + 2.5));
    this.plane.scale.setScalar(this.span / SPAN);
    this.plane.position.set(x.middle, 0.01, z.middle);
  }

  update({ pos, sole }: Solved, props: readonly Prop[]) {
    this.light.fill(1);
    for (const side of ["L", "R"] as const) {
      for (const [bone, wide] of BLOBS) this.blob(pos[`${bone}.${side}`]!, wide);
      this.blob(sole[side], 0.5);
    }
    for (const [bone, wide] of MIDDLE) this.blob(pos[bone]!, wide);
    for (const { object, shade } of props) for (const [at, wide] of shade) this.blob(this.spot.copy(at).applyQuaternion(object.quaternion).add(object.position), wide);
    const out = this.map.image.data as Uint8Array;
    for (let i = 0; i < out.length; i++) out[i] = 255 * (1 - this.light[i]!);
    this.map.needsUpdate = true;
  }
  private blob({ x, y, z }: Vector3, wide: number) {
    const near = Math.min(1, 1 - (y - wide) / 4.2);
    if (near <= 0) return;
    // The higher it is, the wider and fainter its shadow.
    const size = wide * (1.7 - 0.7 * near);
    const { span } = this;
    const { x: midX, z: midZ } = this.plane.position;
    const reach = Math.ceil((size * 2.6 * GRID) / span);
    const [col, row] = [((x - midX) / span + 0.5) * GRID - 0.5, (0.5 - (z - midZ) / span) * GRID - 0.5];
    const [left, right] = [Math.max(0, Math.ceil(col - reach)), Math.min(GRID - 1, Math.floor(col + reach))];
    const fall = -0.5 * (span / GRID / size) ** 2;
    for (let i = left; i <= right; i++) this.across[i] = Math.exp(fall * (i - col) ** 2);
    for (let j = Math.max(0, Math.ceil(row - reach)); j <= Math.min(GRID - 1, Math.floor(row + reach)); j++) {
      const down = near * near * 0.75 * Math.exp(fall * (j - row) ** 2);
      for (let i = left; i <= right; i++) this.light[j * GRID + i]! *= 1 - down * this.across[i]!;
    }
  }
}
