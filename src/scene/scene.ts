import * as THREE from "three";
import { SKY } from "./charts.js";
import {
  arrives, fly, follow, leaves, noseOf, plot, settle, size, sub, unit, viewing,
  type Course, type Craft, type Helm, type Vec,
} from "./flight.js";
import { dice } from "./noise.js";
import { PLACES, type Place } from "./places.js";
import { buildRocket, buildWorld, type Stone, type World } from "./worlds.js";

/**
 * The scene: one space with every place in it, drawn with three.js. It knows
 * nothing of words or buttons (src/scene/cockpit.ts has those); it flies, it
 * draws, and it says where things are on the screen and when the rocket arrives.
 *
 * It draws only while something moves. At a place, with nobody at the helm, the
 * worlds slow down and stop, so nothing moves beside the words, and the loop
 * ends until the visitor does something.
 */
export interface Sight {
  readonly place: Place;
  /** In pixels from the top left of the scene. */
  readonly x: number;
  readonly y: number;
  /** How large the world looks, in pixels, and how far off it is. */
  readonly radius: number;
  readonly distance: number;
}

export interface Hearing {
  /** After every frame: which places can be seen, nearest first. */
  seen(sights: readonly Sight[]): void;
  arrived(place: Place, by: "flight" | "jump"): void;
  left(place: Place): void;
  /** The machine cannot keep up, even with everything turned down. */
  slow(): void;
}

export interface Options {
  readonly canvas: HTMLCanvasElement;
  readonly hearing: Hearing;
  /** No streaks, no swing of the camera: a jump is a cut. */
  readonly still: () => boolean;
  readonly stones: (place: Place) => readonly Stone[];
}

/** Where the light comes from. */
const SUN: Vec = unit([-0.55, 0.42, 0.72]);
/** The start: by the Earth, with the planets ahead. */
const START: Craft = { at: [-58, 34, 235], velocity: [0, 0, 0], yaw: -0.16, pitch: -0.06, yawing: 0, pitching: 0, burning: 0 };
const FIELD = 58;
/** How far behind the rocket the camera flies. */
const BEHIND = 17;
/** Specks of dust around the rocket, and how far the box goes that they are in. */
const DUST = 420;
const BOX = 150;
/** Pixels drawn for each pixel of the page, from the best the screen has downwards. */
const STEPS = [2, 1.5, 1, 0.7, 0.5];
/** A frame may take this long on average before the next step down, in milliseconds. */
const SLOW = 24;
/** Seconds after arriving until the worlds stand still. */
const CALM = 4;

/** The sky of the Earth: every star to magnitude 5 where it is, in the colour it has. */
function buildSky(): THREE.Points {
  const bytes = Uint8Array.from(atob(SKY), (one) => one.charCodeAt(0));
  const count = bytes.length / 5;
  const places = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const [blue, white, orange] = [new THREE.Color(0xa9c4ff), new THREE.Color(0xffffff), new THREE.Color(0xffc09a)];
  const colour = new THREE.Color();
  for (let star = 0; star < count; star += 1) {
    const [a, b, c, d, e] = bytes.subarray(star * 5, star * 5 + 5) as unknown as [number, number, number, number, number];
    const packed = ((b << 24) | (c << 16) | (d << 8) | e) >>> 0;
    const ra = ((((a << 8) | b) / 10) * Math.PI) / 180;
    const dec = ((((packed >>> 13) & 0x7ff) / 10 - 90) * Math.PI) / 180;
    const magnitude = ((packed >>> 6) & 0x7f) / 10 - 2;
    const index = (packed & 0x3f) / 20 - 0.4;
    places.set([Math.cos(dec) * Math.sin(ra) * 5000, Math.sin(dec) * 5000, Math.cos(dec) * Math.cos(ra) * 5000], star * 3);
    if (index < 0.4) colour.copy(blue).lerp(white, Math.max(0, (index + 0.3) / 0.7));
    else colour.copy(white).lerp(orange, Math.min(1, (index - 0.4) / 1.1));
    const bright = Math.min(1, 1.05 - magnitude * 0.12);
    colours.set([colour.r * bright, colour.g * bright, colour.b * bright], star * 3);
    sizes[star] = Math.max(1.5, 5.4 - magnitude * 0.85);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.BufferAttribute(places, 3));
  shape.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  shape.setAttribute("wide", new THREE.BufferAttribute(sizes, 1));
  const sky = new THREE.Points(
    shape,
    new THREE.ShaderMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      uniforms: { ratio: { value: 1 } },
      vertexShader: `attribute float wide; uniform float ratio; varying vec3 tint;
        void main() { tint = color; gl_PointSize = wide * ratio; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec3 tint;
        void main() { float out_ = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(tint, 1.0 - smoothstep(0.55, 1.0, out_));
          #include <colorspace_fragment>
        }`,
    }),
  );
  sky.frustumCulled = false;
  return sky;
}

export class Space {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(FIELD, 1, 0.5, 9000);
  private readonly sky = buildSky();
  private readonly dust: THREE.LineSegments;
  private readonly specks: Float32Array;
  private readonly rocket = buildRocket();
  private readonly worlds = new Map<Place, World>();
  private readonly eye = new THREE.Vector3();
  private readonly gaze = new THREE.Vector3();
  private readonly spot = new THREE.Vector3();

  private craft: Craft = START;
  private helm: Helm = { right: 0, up: 0, thrust: false };
  private course: Course | undefined;
  private goal: Place | undefined;
  private flown = 0;
  private here: Place | undefined;
  private idle = 0;
  private time = 0;
  private flow = 1;
  private bank = 0;
  private flame = 0;
  private wide = FIELD;
  private shift: readonly [number, number] = [0, 0];
  private shifted: [number, number] = [0, 0];

  private width = 1;
  private height = 1;
  private step = 0;
  private frame = 0;
  private last = 0;
  private spent = 0;
  private counted = 0;
  private told = false;
  private open = false;

  constructor(private readonly options: Options) {
    this.renderer = new THREE.WebGLRenderer({ canvas: options.canvas, antialias: true, powerPreference: "high-performance" });
    this.scene.background = new THREE.Color(0x05070b);
    const sunlight = new THREE.DirectionalLight(0xfffaf4, 3.4);
    sunlight.position.set(...SUN);
    const sun = new THREE.Mesh(new THREE.SphereGeometry(95, 32, 24), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    sun.position.set(SUN[0] * 4200, SUN[1] * 4200, SUN[2] * 4200);
    this.scene.add(sunlight, new THREE.AmbientLight(0x9db4e0, 0.28), sun, this.sky, this.rocket.group);

    this.specks = new Float32Array(DUST * 3);
    const roll = dice(99);
    for (let index = 0; index < this.specks.length; index += 1) this.specks[index] = (roll() - 0.5) * BOX;
    const lines = new THREE.BufferGeometry();
    lines.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DUST * 6), 3));
    this.dust = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0xc3d5f5, transparent: true, opacity: 0.55, depthWrite: false }));
    this.dust.frustumCulled = false;
    this.scene.add(this.dust);

    this.step = STEPS.findIndex((ratio) => ratio <= Math.max(1, window.devicePixelRatio));
    if (this.step < 0) this.step = STEPS.length - 1;
    this.settleCamera();
  }

  /** Build the worlds, one a breath, so that the page under them keeps answering. */
  async build(detail: number): Promise<void> {
    for (const place of PLACES) {
      const world = buildWorld(place, SUN, { detail: place.look === "star" ? 8 : detail }, this.options.stones(place));
      this.worlds.set(place, world);
      this.scene.add(world.group);
      if (place.of === undefined) await new Promise((next) => setTimeout(next, 0));
    }
    this.joinStars();
    this.renderer.compile(this.scene, this.camera);
  }

  /** The line of the career, from star to star. */
  private joinStars(): void {
    const line = PLACES.filter(({ of }) => of === "experience");
    const ends: number[] = [];
    line.slice(1).forEach((place, index) => ends.push(...line[index]!.at, ...place.at));
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.BufferAttribute(new Float32Array(ends), 3));
    this.scene.add(new THREE.LineSegments(shape, new THREE.LineBasicMaterial({ color: 0x8fa6cc, transparent: true, opacity: 0.75 })));
  }

  world(place: Place): World | undefined {
    return this.worlds.get(place);
  }

  get place(): Place | undefined {
    return this.here;
  }

  get jumping(): boolean {
    return this.course !== undefined;
  }

  resize(width: number, height: number): void {
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.sharpen();
    this.wake();
  }

  private sharpen(): void {
    const ratio = Math.min(STEPS[this.step]!, Math.max(1, window.devicePixelRatio));
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    (this.sky as unknown as { material: THREE.ShaderMaterial }).material.uniforms["ratio"]!.value = Math.max(1, ratio);
  }

  /** Move the middle of the picture, in pixels, to make room for the words. */
  makeRoom(right: number, down: number): void {
    this.shift = [right, down];
    this.wake();
  }

  steer(helm: Helm): void {
    if (helm.thrust || helm.right !== 0 || helm.up !== 0) this.idle = 0;
    this.helm = helm;
    this.wake();
  }

  /** Go to a place through hyperspace. */
  jump(place: Place): void {
    if (this.here === place && !this.course) return;
    this.leave();
    this.goal = place;
    this.course = plot(this.craft.at, place, PLACES, SUN);
    this.flown = 0;
    this.helm = { right: 0, up: 0, thrust: false };
    if (this.options.still()) this.cutShort();
    this.wake();
  }

  /** End a jump where it was going to end. */
  cutShort(): void {
    if (this.course) this.flown = this.course.seconds;
    this.wake();
  }

  /** Be at a place without having flown there. */
  standAt(place: Place): void {
    this.jump(place);
    this.cutShort();
  }

  start(): void {
    this.open = true;
    this.wake();
  }

  stop(): void {
    this.open = false;
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  wake(): void {
    if (!this.open || this.frame !== 0) return;
    this.last = performance.now();
    this.counted = 0;
    this.spent = 0;
    this.frame = requestAnimationFrame(this.tick);
  }

  private leave(): void {
    if (!this.here) return;
    const place = this.here;
    this.here = undefined;
    this.options.hearing.left(place);
  }

  private readonly tick = (now: number): void => {
    const real = (now - this.last) / 1000;
    this.last = now;
    const dt = Math.min(0.05, Math.max(0.001, real));
    const steering = this.helm.thrust || this.helm.right !== 0 || this.helm.up !== 0;
    this.idle = steering || this.course ? 0 : this.idle + dt;

    if (this.course) {
      this.flown += dt;
      const [craft, done] = follow(this.course, this.flown, this.craft, dt);
      this.craft = craft;
      if (done) {
        const place = this.goal!;
        this.course = undefined;
        this.goal = undefined;
        this.here = place;
        this.settleCamera();
        this.options.hearing.arrived(place, "jump");
      }
    } else if (this.here && !steering && this.idle > 0.4) {
      this.craft = settle(this.craft, this.here, dt);
    } else {
      this.craft = fly(this.craft, this.helm, PLACES, dt);
    }
    if (!this.course) this.lookAround();

    // Beside words the worlds come to rest. Out in the open they go round.
    const calm = this.options.still() || (this.here !== undefined && this.idle > CALM);
    this.flow += ((calm ? 0 : 1) - this.flow) * (1 - Math.exp(-1.6 * dt));
    if (calm && this.flow < 0.01) this.flow = 0;
    this.time += dt * this.flow;

    this.draw(dt);
    this.measure(real);

    const still = calm && this.flow === 0 && !steering && !this.course && size(this.craft.velocity) < 0.05
      && Math.abs(this.shifted[0] - this.shift[0]) + Math.abs(this.shifted[1] - this.shift[1]) < 0.5;
    this.frame = still || !this.open ? 0 : requestAnimationFrame(this.tick);
  };

  /** Has the rocket come to a place, or left one? */
  private lookAround(): void {
    if (this.here && size(sub(this.craft.at, this.here.at)) > leaves(this.here)) this.leave();
    if (this.here) return;
    for (const place of PLACES) {
      if (size(sub(this.craft.at, place.at)) < arrives(place)) {
        this.here = place;
        this.options.hearing.arrived(place, "flight");
        return;
      }
    }
  }

  private settleCamera(): void {
    const [eye, gaze] = this.view();
    this.eye.set(...eye);
    this.gaze.set(...gaze);
  }

  /** Where the camera wants to be, and what it wants to look at. */
  private view(): readonly [Vec, Vec] {
    const { at } = this.craft;
    const nose = noseOf(this.craft);
    const from = (back: number): Vec => [at[0] - nose[0] * back, at[1] - nose[1] * back + back * 0.306, at[2] - nose[2] * back];
    const gaze: Vec = [at[0] + nose[0] * 40, at[1] + nose[1] * 40 + 2, at[2] + nose[2] * 40];
    const { here } = this;
    if (!here || this.course) return [from(BEHIND), gaze];
    // At a place, look at the place, more so the nearer the rocket is to where one stands to look.
    const far = size(sub(at, here.at));
    const near = Math.min(1, Math.max(0, (arrives(here) * 1.25 - far) / (arrives(here) * 1.25 - viewing(here) || 1)));
    const lookAt = (index: 0 | 1 | 2): number => gaze[index] + (here.at[index] - gaze[index]) * near * (this.idle > 0 ? 0.92 : 0.4);
    // Step back until the whole of it, with what goes round it, fits beside the words.
    const free = Math.min(this.width / 2 - Math.abs(this.shift[0]), this.height / 2 - Math.abs(this.shift[1]));
    const focal = this.height / 2 / Math.tan(((FIELD + (this.width < this.height ? 12 : 0)) * Math.PI) / 360);
    const reach = here.radius * (this.worlds.get(here)?.ring ? 1.75 : 1.35);
    const back = Math.min(BEHIND + viewing(here) * 1.3, Math.max(BEHIND, (reach * focal) / Math.max(60, free) - far));
    return [from(BEHIND + (back - BEHIND) * near), [lookAt(0), lookAt(1), lookAt(2)]];
  }

  private draw(dt: number): void {
    const { craft, rocket, camera } = this;
    const speed = size(craft.velocity);
    const still = this.options.still();

    // The rocket leans into its turns.
    const lean = Math.max(-0.7, Math.min(0.7, craft.yawing * 0.55));
    this.bank += (lean - this.bank) * (1 - Math.exp(-6 * dt));
    rocket.group.position.set(...craft.at);
    rocket.group.rotation.set(craft.pitch, craft.yaw, this.bank, "YXZ");
    const push = this.course ? Math.min(1.7, 0.4 + speed / 260) : craft.burning > 0 ? 0.75 + Math.min(0.35, craft.burning * 0.1) : 0;
    this.flame += (push - this.flame) * (1 - Math.exp(-9 * dt));
    rocket.burn(this.flame * (still ? 1 : 0.94 + 0.06 * Math.sin(this.last / 21)));

    const [eye, gaze] = this.view();
    const follow_ = still ? 1 : 1 - Math.exp(-(this.course ? 14 : 5.5) * dt);
    this.eye.lerp(this.spot.set(...eye), follow_);
    this.gaze.lerp(this.spot.set(...gaze), still ? 1 : 1 - Math.exp(-(this.here ? 3.2 : 7) * dt));
    camera.position.copy(this.eye);
    camera.lookAt(this.gaze);
    const field = still ? FIELD : FIELD + Math.min(30, speed * 0.045) + (this.width < this.height ? 12 : 0);
    this.wide += (field - this.wide) * (1 - Math.exp(-6 * dt));
    camera.fov = still && this.width < this.height ? FIELD + 12 : this.wide;
    for (const index of [0, 1] as const) this.shifted[index] += (this.shift[index] - this.shifted[index]) * (still ? 1 : 1 - Math.exp(-5 * dt));
    camera.setViewOffset(this.width, this.height, this.shifted[0], this.shifted[1], this.width, this.height);
    camera.updateProjectionMatrix();
    this.sky.position.copy(this.eye);

    this.blowDust(still ? 0 : speed);
    for (const world of this.worlds.values()) world.move?.(this.time);
    this.renderer.render(this.scene, camera);
    this.options.hearing.seen(this.sights());
  }

  /** The dust stands still and the rocket flies through it: the faster, the longer each speck looks. In a jump they are the lines of hyperspace. */
  private blowDust(speed: number): void {
    const { specks, eye } = this;
    const line = (this.dust as { geometry: THREE.BufferGeometry }).geometry.getAttribute("position");
    const long = speed < 1 ? 0 : Math.min(0.13, 0.012 + speed * 0.00016);
    const [vx, vy, vz] = this.craft.velocity;
    const [ex, ey, ez] = [eye.x, eye.y, eye.z];
    for (let index = 0; index < DUST; index += 1) {
      const at = index * 3;
      const wrap = (value: number, middle: number): number => value - Math.floor((value - middle) / BOX + 0.5) * BOX;
      const x = (specks[at] = wrap(specks[at]!, ex));
      const y = (specks[at + 1] = wrap(specks[at + 1]!, ey));
      const z = (specks[at + 2] = wrap(specks[at + 2]!, ez));
      line.array.set([x, y, z, x - vx * long, y - vy * long, z - vz * long], index * 6);
    }
    line.needsUpdate = true;
    this.dust.visible = speed > 2;
    (this.dust as { material: THREE.Material }).material.opacity = Math.min(0.8, 0.12 + speed / 420);
  }

  private sights(): readonly Sight[] {
    const { eye, spot, camera } = this;
    const from: Vec = [eye.x, eye.y, eye.z];
    const focal = this.height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const sights: Sight[] = [];
    for (const place of PLACES) {
      const way = sub(place.at, from);
      const distance = size(way);
      spot.set(...place.at).project(camera);
      if (spot.z > 1 || Math.abs(spot.x) > 1.1 || Math.abs(spot.y) > 1.1) continue;
      const toward = unit(way);
      const behind = PLACES.some((other) => {
        if (other === place) return false;
        const between = sub(other.at, from);
        const near = between[0] * toward[0] + between[1] * toward[1] + between[2] * toward[2];
        return near > 0 && near < distance && Math.sqrt(Math.max(0, size(between) ** 2 - near ** 2)) < other.radius;
      });
      if (behind) continue;
      sights.push({ place, x: ((spot.x + 1) / 2) * this.width, y: ((1 - spot.y) / 2) * this.height, radius: (place.radius / distance) * focal, distance });
    }
    return sights.sort((a, b) => a.distance - b.distance);
  }

  /** Turn the sharpness down when frames come too slowly, a step at a time. */
  private measure(real: number): void {
    // A tab that was away, or the first frames after a rest, say nothing about the machine.
    if (real > 0.5 || this.told) return;
    this.counted += 1;
    if (this.counted < 6) return;
    this.spent += real * 1000;
    if (this.counted < 46) return;
    const mean = this.spent / 40;
    this.counted = 6;
    this.spent = 0;
    if (mean < SLOW) return;
    if (this.step < STEPS.length - 1) {
      this.step += 1;
      this.sharpen();
    } else if (mean > 60) {
      this.told = true;
      this.options.hearing.slow();
    }
  }

  /** What the last frame took to draw, for the checks. */
  get cost(): { readonly calls: number; readonly triangles: number; readonly ratio: number } {
    const { calls, triangles } = this.renderer.info.render;
    return { calls, triangles, ratio: STEPS[this.step]! };
  }
}
