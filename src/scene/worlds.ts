import * as THREE from "three";
import { LAND } from "./charts.js";
import type { Vec } from "./flight.js";
import { dice, makeNoise } from "./noise.js";
import type { Look, Place } from "./places.js";

/**
 * The worlds, built from numbers: no pictures and no models are downloaded.
 *
 * A project's world says what the project is, as its drawing in images/worlds/
 * does: KeyQuorum has three moons and two of them are in, and its ring is its
 * history, a stone for each entry; Flinstone is stone; QPU is a qubit's state on
 * its sphere; Homework Central is ruled paper; twelve satellites go round the
 * DevOps team's; something dark stands in front of the MiTM lab's; the hospital
 * record has 26 lights. The Earth is the Earth, with a light on Sellersburg.
 */
export interface World {
  readonly group: THREE.Group;
  /** Called while time runs. `time` is in seconds and stands still when the scene does. */
  move?(time: number): void;
  /** The stones of a ring, for the list that goes with them. */
  readonly ring?: { light(index: number | undefined): void };
}

/** One entry of a timeline, as a stone. */
export interface Stone {
  readonly release: boolean;
}

export interface Quality {
  /** Faces along one edge of a world. */
  readonly detail: number;
}

type Shape = (x: number, y: number, z: number) => number;
type Paint = (x: number, y: number, z: number, height: number, into: THREE.Color) => void;

const INK = 0x16233d;
const STEEL = 0xcfd7e3;
const BLUE = 0x1f5fd0;
const HOT = 0xff7a45;

/**
 * A round world: a cube blown up to a sphere, so there are no poles where faces
 * crowd. `shape` is how high the ground is at a point of the unit sphere, in
 * radii, and `paint` its colour. Slopes are measured, not averaged, so the six
 * sides meet without a seam.
 */
function globe(radius: number, detail: number, shape: Shape, paint: Paint, flat = false): THREE.Mesh {
  const row = detail + 1;
  const places = new Float32Array(6 * row * row * 3);
  const slopes = new Float32Array(places.length);
  const colours = new Float32Array(places.length);
  const faces: number[] = [];
  const colour = new THREE.Color();
  const sides: readonly (readonly [Vec, Vec, Vec])[] = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const step = 0.9 / detail;
  const lift = (x: number, y: number, z: number): Vec => {
    const long = Math.hypot(x, y, z);
    const [a, b, c] = [x / long, y / long, z / long];
    const high = radius * (1 + shape(a, b, c));
    return [a * high, b * high, c * high];
  };
  let at = 0;
  for (const [out, right, up] of sides) {
    const first = at / 3;
    for (let j = 0; j < row; j += 1) {
      for (let i = 0; i < row; i += 1) {
        // Even angles, so that faces are about the same size in the middle and at the edge.
        const u = Math.tan((i / detail - 0.5) * (Math.PI / 2));
        const v = Math.tan((j / detail - 0.5) * (Math.PI / 2));
        const long = Math.hypot(1, u, v);
        const x = (out[0] + right[0] * u + up[0] * v) / long;
        const y = (out[1] + right[1] * u + up[1] * v) / long;
        const z = (out[2] + right[2] * u + up[2] * v) / long;
        const height = shape(x, y, z);
        places[at] = x * radius * (1 + height);
        places[at + 1] = y * radius * (1 + height);
        places[at + 2] = z * radius * (1 + height);
        if (!flat) {
          const p = lift(x + right[0] * step, y + right[1] * step, z + right[2] * step);
          const q = lift(x + up[0] * step, y + up[1] * step, z + up[2] * step);
          const [ax, ay, az] = [p[0] - places[at]!, p[1] - places[at + 1]!, p[2] - places[at + 2]!];
          const [bx, by, bz] = [q[0] - places[at]!, q[1] - places[at + 1]!, q[2] - places[at + 2]!];
          const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
          const n = Math.hypot(nx, ny, nz) || 1;
          slopes[at] = nx / n;
          slopes[at + 1] = ny / n;
          slopes[at + 2] = nz / n;
        }
        paint(x, y, z, height, colour);
        colours[at] = colour.r;
        colours[at + 1] = colour.g;
        colours[at + 2] = colour.b;
        at += 3;
        if (i < detail && j < detail) {
          const a = first + j * row + i;
          faces.push(a, a + 1, a + row + 1, a, a + row + 1, a + row);
        }
      }
    }
  }
  const body = new THREE.BufferGeometry();
  body.setAttribute("position", new THREE.BufferAttribute(places, 3));
  body.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  body.setIndex(faces.length > 65_000 * 6 ? faces : faces);
  if (flat) body.computeVertexNormals();
  else body.setAttribute("normal", new THREE.BufferAttribute(slopes, 3));
  return new THREE.Mesh(body, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat }));
}

/** Air: a thin rim of light on the day side, and nothing on the night side. */
function air(radius: number, colour: number, sun: Vec, strength = 0.75): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.1, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      uniforms: { tint: { value: new THREE.Color(colour) }, sun: { value: new THREE.Vector3(...sun) }, strength: { value: strength } },
      vertexShader: `varying vec3 out_; varying vec3 seen;
        void main() {
          out_ = normalize(mat3(modelMatrix) * normal);
          vec4 at = modelMatrix * vec4(position, 1.0);
          seen = normalize(cameraPosition - at.xyz);
          gl_Position = projectionMatrix * viewMatrix * at;
        }`,
      fragmentShader: `uniform vec3 tint; uniform vec3 sun; uniform float strength; varying vec3 out_; varying vec3 seen;
        void main() {
          float rim = clamp(-dot(normalize(out_), normalize(seen)) / 0.42, 0.0, 1.0);
          float day = smoothstep(-0.25, 0.6, dot(normalize(out_), sun));
          gl_FragColor = vec4(tint, rim * rim * rim * day * strength);
          #include <colorspace_fragment>
        }`,
    }),
  );
}

const lambert = (color: number, emissive = 0x000000): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color, emissive });
const mix = (into: THREE.Color, from: THREE.Color, to: THREE.Color, part: number): void => {
  into.copy(from).lerp(to, Math.min(1, Math.max(0, part)));
};
const tones = (...colours: number[]): THREE.Color[] => colours.map((one) => new THREE.Color(one));

/** Hills on hills. */
function hills(seed: number, scale: number, layers: number): Shape {
  const noise = makeNoise(seed);
  return (x, y, z) => {
    let sum = 0;
    let part = 0.5;
    let wide = scale;
    for (let layer = 0; layer < layers; layer += 1) {
      sum += part * noise(x * wide, y * wide, z * wide);
      part /= 2;
      wide *= 2.03;
    }
    return sum;
  };
}

/** Points spread evenly over a sphere, the same every time. */
function spread(count: number, seed: number): Vec[] {
  const roll = dice(seed);
  return Array.from({ length: count }, (_, index) => {
    const y = 1 - (2 * (index + 0.5)) / count;
    const turn = index * 2.39996 + roll() * 0.7;
    const wide = Math.sqrt(1 - y * y);
    return [Math.cos(turn) * wide, y, Math.sin(turn) * wide];
  });
}

/** Bowls with a raised edge. */
function craters(seed: number, count: number, widest: number): Shape {
  const roll = dice(seed);
  const bowls = spread(count, seed).map((at) => ({ at, wide: widest * (0.25 + 0.75 * roll() ** 2) }));
  return (x, y, z) => {
    let sum = 0;
    for (const { at, wide } of bowls) {
      const near = Math.hypot(x - at[0], y - at[1], z - at[2]) / wide;
      if (near < 1) sum -= wide * 0.24 * (1 - near ** 3);
      else if (near < 1.5) sum += wide * 0.09 * (1 - Math.abs(near - 1.12) / 0.4 > 0 ? 1 - Math.abs(near - 1.12) / 0.4 : 0);
    }
    return sum;
  };
}

/** A panel of solar cells, a truss, a hull: the parts of whatever people built. */
function panel(width: number, height: number): THREE.Group {
  const group = new THREE.Group();
  const cells = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.12), lambert(BLUE, 0x07142e));
  const edge = new THREE.Mesh(new THREE.BoxGeometry(width * 1.04, 0.16, 0.2), lambert(STEEL));
  group.add(cells, edge);
  return group;
}

type Build = (place: Place, sun: Vec, quality: Quality, stones: readonly Stone[]) => World;

const land = (() => {
  let cells: Uint8Array | undefined;
  return (latitude: number, longitude: number): boolean => {
    cells ??= Uint8Array.from(atob(LAND), (one) => one.charCodeAt(0));
    const i = Math.min(239, Math.max(0, Math.floor((longitude + 180) / 1.5)));
    const j = Math.min(119, Math.max(0, Math.floor((90 - latitude) / 1.5)));
    const cell = j * 240 + i;
    return (cells[cell >> 3]! & (128 >> (cell & 7))) !== 0;
  };
})();

/** A latitude and longitude on the unit sphere: north up, and 90 west towards the viewer at the start. */
function onEarth(latitude: number, longitude: number): Vec {
  const [a, b] = [(latitude * Math.PI) / 180, ((longitude + 90) * Math.PI) / 180];
  return [Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}

const BUILD: Readonly<Record<Look, Build>> = {
  earth({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const wobble = hills(3, 9, 3);
    const [deep, shallow, green, dry, ice] = tones(0x0d3f8f, 0x2a6fc4, 0x3f7d4f, 0xa89468, 0xf2f5f8) as [THREE.Color, THREE.Color, THREE.Color, THREE.Color, THREE.Color];
    const shore = (x: number, y: number, z: number): number => {
      // A few looks close by make a soft shore out of square cells.
      const latitude = (Math.asin(y) * 180) / Math.PI;
      const longitude = (Math.atan2(x, z) * 180) / Math.PI - 90;
      let sum = 0;
      for (const [up, side] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.8], [0, -0.8]] as const) {
        const east = longitude + side + wobble(x, y, z) * 2.2;
        sum += land(latitude + up + wobble(y, z, x) * 2.2, east < -180 ? east + 360 : east > 180 ? east - 360 : east) ? 0.2 : 0;
      }
      return sum;
    };
    group.add(
      globe(radius, detail * 2, (x, y, z) => (shore(x, y, z) > 0.5 ? 0.006 + 0.012 * Math.max(0, wobble(z, x, y)) : 0), (x, y, z, _, into) => {
        const part = shore(x, y, z);
        if (part > 0.5) mix(into, green, dry, 0.5 + 2.2 * wobble(x * 0.4, y * 0.4, z * 0.4) + (Math.abs(Math.abs(y) - 0.38) < 0.16 ? 0.35 : -0.2));
        else mix(into, deep, shallow, part * 2);
        const cold = Math.abs(y) + wobble(x, z, y) * 0.05;
        if (cold > 0.94 || (part > 0.5 && y > 0.9)) into.copy(ice);
      }),
      air(radius, 0x7fb2ff, sun, 0.9),
    );
    // Sellersburg, Indiana.
    const home = onEarth(38.398, -85.755);
    const beacon = new THREE.Mesh(new THREE.ConeGeometry(0.9, 9, 12), new THREE.MeshBasicMaterial({ color: HOT }));
    beacon.position.set(home[0] * (radius + 4.5), home[1] * (radius + 4.5), home[2] * (radius + 4.5));
    beacon.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...home));
    group.add(beacon);
    return { group };
  },

  keyquorum({ radius }, sun, { detail }, stones) {
    const group = new THREE.Group();
    const rough = hills(21, 2.4, 4);
    const [dark, mid, pale] = tones(0x33456b, 0x5f7299, 0xa9b8d4) as [THREE.Color, THREE.Color, THREE.Color];
    const planet = globe(radius, detail, (x, y, z) => 0.05 * rough(x, y * 2.4, z), (x, y, z, height, into) => {
      const band = Math.sin(y * 13 + rough(x, y, z) * 5);
      if (band > 0) mix(into, mid, pale, band * 0.8 + height * 4);
      else mix(into, mid, dark, -band);
    });
    group.add(planet, air(radius, 0x9db9ff, sun, 0.55));

    // The ring is the project's history: a stone for each entry, the oldest first.
    const ring = new THREE.Group();
    ring.rotation.set(0.42, 0, -0.22);
    const wide = radius * 1.72;
    const track = new THREE.Mesh(new THREE.TorusGeometry(wide, 0.22, 6, 160), new THREE.MeshBasicMaterial({ color: 0x8799bd }));
    track.rotation.x = Math.PI / 2;
    ring.add(track);
    const roll = dice(5);
    const rocks = stones.map(({ release }, index) => {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(release ? 3.4 : 1.7 + roll() * 0.5, 0), new THREE.MeshLambertMaterial({ color: release ? 0xf2f5f8 : STEEL, flatShading: true }));
      const turn = -Math.PI * 0.25 + (index / Math.max(1, stones.length)) * Math.PI * 1.86;
      rock.position.set(Math.cos(turn) * wide, 0, Math.sin(turn) * wide);
      rock.rotation.set(roll() * 6, roll() * 6, 0);
      ring.add(rock);
      return rock;
    });
    group.add(ring);

    // Two of three: two moons are in, and lit; the third is not.
    const moons = [0, 1, 2].map((index) => {
      const moon = new THREE.Mesh(new THREE.SphereGeometry(5.2, 24, 16), index < 2 ? lambert(0x3f86ff, 0x0d2f73) : lambert(0x55617a));
      group.add(moon);
      return moon;
    });
    const plain = rocks.map((rock) => (rock.material as THREE.MeshLambertMaterial).color.clone());
    return {
      group,
      move(time) {
        planet.rotation.y = time * 0.05;
        moons.forEach((moon, index) => {
          const turn = time * 0.09 + (index * Math.PI * 2) / 3 + 0.6;
          moon.position.set(Math.cos(turn) * radius * 1.38, Math.sin(turn * 1) * radius * 0.5, Math.sin(turn) * radius * 1.3);
        });
      },
      ring: {
        light(index) {
          rocks.forEach((rock, one) => {
            const on = one === index;
            const look = rock.material as THREE.MeshLambertMaterial;
            look.color.copy(on ? new THREE.Color(HOT) : plain[one]!);
            look.emissive.set(on ? 0x7a2a08 : 0x000000);
            rock.scale.setScalar(on ? 2 : 1);
          });
        },
      },
    };
  },

  flinstone({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const rough = hills(7, 1.7, 5);
    const holes = craters(8, 26, 0.34);
    const [dark, clay, pale] = tones(0x6e2f1c, 0xb75c36, 0xe3a07a) as [THREE.Color, THREE.Color, THREE.Color];
    // Terraces: stone breaks in steps.
    const shape: Shape = (x, y, z) => {
      const high = rough(x, y, z) * 0.62;
      const step = Math.round(high * 14) / 14;
      return step * 0.55 + high * 0.1 + holes(x, y, z);
    };
    group.add(globe(radius, Math.round(detail * 0.62), shape, (x, y, z, height, into) => {
      if (height < 0) mix(into, clay, dark, -height * 9);
      else mix(into, clay, pale, height * 6);
    }, true), air(radius, 0xffb08a, sun, 0.35));
    return { group, move(time) { group.rotation.y = time * 0.03; } };
  },

  qpu({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const [pale, white] = tones(0xb9c9e6, 0xf6f8fc) as [THREE.Color, THREE.Color];
    const wave = hills(4, 3, 2);
    group.add(globe(radius, detail, () => 0, (x, y, z, _, into) => mix(into, pale, white, 0.5 + Math.sin((y + wave(x, y, z) * 0.35) * 26) * 0.5)), air(radius, 0xbcd4ff, sun, 0.8));
    // The sphere a qubit's state is drawn on: its circles, its axis, and the state.
    for (const turn of [[Math.PI / 2, 0], [0, 0], [0, Math.PI / 2]] as const) {
      const circle = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.012, 0.35, 6, 120), new THREE.MeshLambertMaterial({ color: 0x4a5a78 }));
      circle.rotation.set(turn[0], turn[1], 0);
      group.add(circle);
    }
    const axis = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, radius * 2.9, 10), lambert(STEEL));
    group.add(axis);
    const state = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, radius * 1.5, 16), lambert(BLUE, 0x0b2a66));
    shaft.position.y = radius * 0.75;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(4.6, 11, 20), lambert(BLUE, 0x0b2a66));
    tip.position.y = radius * 1.5 + 5;
    state.add(shaft, tip);
    group.add(state);
    return {
      group,
      // The state goes round the axis, as one with energy does.
      move(time) {
        state.rotation.set(0, time * 0.35, 0.72, "YXZ");
      },
    };
  },

  "homework-central"({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const [paper, rule, margin] = tones(0xf4f6fa, 0x2f6fd8, 0xd2382d) as [THREE.Color, THREE.Color, THREE.Color];
    const crumple = hills(12, 1.6, 4);
    const line = (y: number): number => Math.abs(((y * 9 + 100.5) % 1) - 0.5);
    const planet = globe(radius, Math.round(detail * 1.6), (x, y, z) => 0.045 * crumple(x, y, z) - (line(y) < 0.045 ? 0.006 : 0), (x, y, z, _, into) => {
      into.copy(paper);
      if (line(y) < 0.06) into.copy(rule);
      if (Math.abs(x + 0.42) < 0.014 && z > -0.2) into.copy(margin);
    });
    group.add(planet, air(radius, 0xdfe9ff, sun, 0.6));
    return { group, move(time) { planet.rotation.y = 0.35 * Math.sin(time * 0.06); } };
  },

  "devops-team"({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const rough = hills(31, 1.8, 5);
    const [sea, green, pale] = tones(0x0f4a3a, 0x2c8a63, 0xa7d9b8) as [THREE.Color, THREE.Color, THREE.Color];
    const planet = globe(radius, detail, (x, y, z) => Math.max(0, rough(x, y, z)) * 0.22, (x, y, z, height, into) => {
      if (height <= 0) into.copy(sea);
      else mix(into, green, pale, height * 9);
    });
    group.add(planet, air(radius, 0x8ff0c0, sun, 0.6));
    // Twelve roles, one of them at work.
    const team = new THREE.Group();
    team.rotation.set(0.35, 0, 0.18);
    const orbit = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.85, 0.14, 6, 140), new THREE.MeshBasicMaterial({ color: 0x6f8f86 }));
    orbit.rotation.x = Math.PI / 2;
    const wheel = new THREE.Group();
    for (let role = 0; role < 12; role += 1) {
      const turn = (role / 12) * Math.PI * 2;
      const craft = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 4, 12), role === 0 ? lambert(0x3f86ff, 0x0d2f73) : lambert(0xe9eef5));
      const [left, right] = [panel(4.4, 2.4), panel(4.4, 2.4)];
      left.position.x = -4;
      right.position.x = 4;
      craft.add(hull, left, right);
      craft.position.set(Math.cos(turn) * radius * 1.85, 0, Math.sin(turn) * radius * 1.85);
      craft.rotation.y = -turn;
      wheel.add(craft);
    }
    team.add(orbit, wheel);
    group.add(team);
    return {
      group,
      move(time) {
        planet.rotation.y = time * 0.05;
        wheel.rotation.y = time * 0.12;
      },
    };
  },

  "mitm-lab"({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const dust = hills(41, 2, 5);
    const holes = craters(42, 34, 0.24);
    const [grey, pale] = tones(0x7e8aa0, 0xe6ebf3) as [THREE.Color, THREE.Color];
    group.add(globe(radius, detail, (x, y, z) => 0.05 * dust(x, y, z) + holes(x, y, z) * 0.6, (x, y, z, height, into) => mix(into, grey, pale, 0.62 + height * 7 + dust(x, y, z) * 0.4)), air(radius, 0xc9d6ee, sun, 0.3));
    // What listens in stands between the world and whoever looks at it.
    const [black, night] = tones(0x0b0f18, 0x2f3d59) as [THREE.Color, THREE.Color];
    const between = globe(radius * 0.46, Math.round(detail * 0.7), (x, y, z) => 0.12 * dust(z, x, y), (x, y, z, height, into) => mix(into, black, night, 0.4 + height * 8));
    const glow = air(radius * 0.46, 0xff5b4a, sun, 0.9);
    const listener = new THREE.Group();
    listener.add(between, glow);
    group.add(listener);
    return {
      group,
      move(time) {
        const turn = 0.5 + Math.sin(time * 0.08) * 0.35;
        listener.position.set(sun[0] * radius * 1.75 - Math.sin(turn) * radius * 0.8, sun[1] * radius * 0.4 - radius * 0.35, sun[2] * radius * 1.75 + Math.cos(turn) * radius * 0.35);
        between.rotation.y = time * 0.1;
      },
    };
  },

  emr({ radius }, sun, { detail }) {
    const group = new THREE.Group();
    const rough = hills(51, 1.4, 5);
    const [low, green, high] = tones(0x123f34, 0x23795a, 0x6fc09a) as [THREE.Color, THREE.Color, THREE.Color];
    const planet = new THREE.Group();
    const shape: Shape = (x, y, z) => 0.13 * rough(x, y, z);
    planet.add(globe(radius, detail, shape, (x, y, z, height, into) => {
      if (height < 0) mix(into, green, low, -height * 26);
      else mix(into, green, high, height * 18);
    }));
    const light = new THREE.MeshBasicMaterial({ color: 0xfff1e6 });
    for (const [x, y, z] of spread(26, 26)) {
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.95, 10, 8), light);
      const high_ = radius * (1 + shape(x, y, z)) + 0.8;
      lamp.position.set(x * high_, y * high_, z * high_);
      planet.add(lamp);
    }
    group.add(planet, air(radius, 0x9fe8c6, sun, 0.6));
    return { group, move(time) { planet.rotation.y = time * 0.05; } };
  },

  moon({ radius }, _sun, { detail }) {
    const group = new THREE.Group();
    const dust = hills(61, 2.2, 5);
    const holes = craters(62, 60, 0.3);
    const [dark, pale] = tones(0x69717f, 0xdde2ea) as [THREE.Color, THREE.Color];
    group.add(globe(radius, detail, (x, y, z) => holes(x, y, z) + 0.025 * dust(x, y, z), (x, y, z, height, into) => mix(into, dark, pale, 0.75 + height * 6 + dust(x * 0.5, y * 0.5, z * 0.5) * 0.9)));
    return { group, move(time) { group.rotation.y = time * 0.02; } };
  },

  station({ radius }) {
    const group = new THREE.Group();
    const steel = lambert(STEEL);
    const truss = new THREE.Mesh(new THREE.BoxGeometry(radius * 3.4, 1.6, 1.6), lambert(0x8d9ab0));
    group.add(truss);
    // One module for each kind of skill.
    for (let index = 0; index < 4; index += 1) {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 15, 20), index === 0 ? lambert(0xf2f5f8) : steel);
      hull.position.set((index - 1.5) * 9.6, index % 2 === 0 ? 5.6 : -5.6, 0);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 4, 2.4, 20), lambert(0x5f7299));
      cap.position.set(hull.position.x, hull.position.y + (index % 2 === 0 ? 8.7 : -8.7), 0);
      if (index % 2 === 1) cap.rotation.x = Math.PI;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(5, 1.1, 0.4), new THREE.MeshBasicMaterial({ color: 0xdff0ff }));
      lamp.position.set(hull.position.x, hull.position.y, 4);
      group.add(hull, cap, lamp);
    }
    for (const side of [-1, 1]) {
      for (const up of [-1, 1]) {
        const wing = panel(15, 9);
        wing.position.set(side * radius * 1.35, up * 6.6, 0);
        group.add(wing);
      }
    }
    return { group, move(time) { group.rotation.y = -0.5 + Math.sin(time * 0.07) * 0.25; } };
  },

  relay({ radius }) {
    const group = new THREE.Group();
    const bowl = new THREE.LatheGeometry(Array.from({ length: 12 }, (_, step) => new THREE.Vector2(step * 0.75, (step * 0.75) ** 2 * 0.055)), 32);
    const dish = new THREE.Mesh(bowl, new THREE.MeshLambertMaterial({ color: 0xf2f5f8, side: THREE.DoubleSide }));
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 6, 8), lambert(0x8d9ab0));
    feed.position.y = 3;
    const horn = new THREE.Mesh(new THREE.SphereGeometry(0.8, 14, 10), lambert(HOT, 0x5a2208));
    horn.position.y = 6;
    const face = new THREE.Group();
    face.add(dish, feed, horn);
    face.rotation.set(0.5, 0, 1);
    const hull = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 7), lambert(0x5f7299));
    hull.position.set(1.5, -3.4, 0);
    group.add(face, hull);
    for (const side of [-1, 1]) {
      const wing = panel(radius * 1.2, 4.6);
      wing.position.set(1.5 , -3.4, side * 10.4);
      wing.rotation.set(0, Math.PI / 2, 0);
      group.add(wing);
    }
    return { group };
  },

  star({ radius, id }) {
    const group = new THREE.Group();
    const now = id === "stop-now";
    const colour = now ? 0x8ab6ff : id === "stop-ground" ? 0xffb08a : 0xf2f5f8;
    group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 5), new THREE.MeshBasicMaterial({ color: colour })));
    // Its light, falling off to nothing at the edge.
    group.add(
      new THREE.Mesh(
        new THREE.SphereGeometry(radius * 1.9, 32, 24),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { tint: { value: new THREE.Color(colour) } },
          vertexShader: `varying float face; void main() { vec4 at = modelViewMatrix * vec4(position, 1.0); face = dot(normalize(normalMatrix * normal), normalize(-at.xyz)); gl_Position = projectionMatrix * at; }`,
          fragmentShader: `uniform vec3 tint; varying float face; void main() { gl_FragColor = vec4(tint, pow(clamp(face, 0.0, 1.0), 3.5) * 0.5); }`,
        }),
      ),
    );
    return { group };
  },
};

export function buildWorld(place: Place, sun: Vec, quality: Quality, stones: readonly Stone[] = []): World {
  const world = BUILD[place.look](place, sun, quality, stones);
  world.group.position.set(...place.at);
  world.move?.(0);
  return world;
}

/** The rocket, and its flame. The nose is -z, as the flight has it. */
export function buildRocket(): { readonly group: THREE.Group; burn(strength: number): void } {
  const group = new THREE.Group();
  const outline = [[0, 3.4], [0.32, 2.9], [0.72, 1.9], [0.98, 0.6], [1, -0.6], [0.86, -1.7], [0.6, -2.3], [0, -2.3]] as const;
  const hull = new THREE.LatheGeometry(outline.slice(3).map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const nose = new THREE.LatheGeometry(outline.slice(0, 4).map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const body = new THREE.Group();
  body.add(new THREE.Mesh(hull, lambert(0xf6f8fc)), new THREE.Mesh(nose, lambert(BLUE, 0x061530)));
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.7, 0.6, 20, 1, true), new THREE.MeshLambertMaterial({ color: 0x55617a, side: THREE.DoubleSide }));
  bell.position.y = -2.5;
  body.add(bell);
  for (let index = 0; index < 3; index += 1) {
    const fin = new THREE.BufferGeometry();
    fin.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0.8, 0, 0.07, 2.05, -2.5, 0.05, 0.62, -2, 0.07, 0.8, 0, -0.07, 2.05, -2.5, -0.05, 0.62, -2, -0.07]), 3));
    fin.setIndex([0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4]);
    fin.computeVertexNormals();
    const mesh = new THREE.Mesh(fin, new THREE.MeshLambertMaterial({ color: BLUE, emissive: 0x061530, side: THREE.DoubleSide, flatShading: true }));
    mesh.rotation.y = (index * Math.PI * 2) / 3 + Math.PI / 6;
    body.add(mesh);
  }
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.09, 10, 24), lambert(STEEL));
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.38, 18, 12), lambert(INK, 0x10305f));
  for (const part of [rim, glass]) part.position.set(0, 0.95, 0.88);
  glass.scale.set(1, 1, 0.4);
  body.add(rim, glass);
  const flame = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.ConeGeometry(0.55, 3, 18).rotateX(Math.PI).translate(0, -1.5, 0), new THREE.MeshBasicMaterial({ color: HOT, transparent: true, opacity: 0.85 }));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.8, 14).rotateX(Math.PI).translate(0, -0.9, 0), new THREE.MeshBasicMaterial({ color: 0xffe3d3 }));
  flame.add(outer, inner);
  flame.position.y = -2.7;
  body.add(flame);
  // Stood up above, laid down here: +y becomes -z, and the window looks up.
  body.rotation.x = -Math.PI / 2;
  group.add(body);
  return {
    group,
    burn(strength) {
      flame.visible = strength > 0.02;
      flame.scale.set(0.7 + strength * 0.4, Math.max(0.01, strength), 0.7 + strength * 0.4);
    },
  };
}
