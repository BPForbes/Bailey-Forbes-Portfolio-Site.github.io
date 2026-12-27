/**
 * How the rocket flies. No page and no 3D library in here, so the tests can fly
 * it too (tests/flight.test.mjs).
 *
 * It is light physics, made to be steered with one hand: the engine pushes along
 * the nose, space has a little drag so that a rocket let go drifts to rest, the
 * way it moves swings round to where it points, a world pulls gently when it is
 * near, and nobody can crash: close to the ground the rocket floats.
 */
export type Vec = readonly [number, number, number];

export interface Body {
  readonly at: Vec;
  readonly radius: number;
}

export interface Craft {
  readonly at: Vec;
  readonly velocity: Vec;
  /** Where the nose points: turned left from straight ahead (-z), and raised, in radians. */
  readonly yaw: number;
  readonly pitch: number;
  /** How fast it turns, for a turn that starts and ends softly. */
  readonly yawing: number;
  readonly pitching: number;
  /** How long the engine has burned without a pause, in seconds. */
  readonly burning: number;
}

export interface Helm {
  /** -1 to 1: right and up are positive. */
  readonly right: number;
  readonly up: number;
  readonly thrust: boolean;
}

/** Radians a second at full rudder. */
const TURN = 1.15;
/** The nose never goes straight up or down: there is always a way up on the screen. */
const STEEPEST = 1.25;
/** How quickly a turn answers. */
const ANSWER = 5;
/** Push along the nose, a second, at first and after a few seconds of burning. */
const PUSH = 46;
const PUSH_LATER = 92;
const LATER = 4;
/** What a second in space takes off the speed, with the engine on and off. */
const DRAG = 0.36;
const DRIFT_DRAG = 0.75;
/** How quickly the way it moves swings round to where it points. */
const GRIP = 1.9;
/** The pull at the ground of a world, a second, and how many radii out it is felt. */
const PULL = 9;
const REACH = 4;
/** How far over the ground the rocket floats at least. */
const HOVER = 6;

export const add = (a: Vec, b: Vec, times = 1): Vec => [a[0] + b[0] * times, a[1] + b[1] * times, a[2] + b[2] * times];
export const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const size = (a: Vec): number => Math.hypot(a[0], a[1], a[2]);
export const times = (a: Vec, by: number): Vec => [a[0] * by, a[1] * by, a[2] * by];
export const unit = (a: Vec): Vec => times(a, 1 / (size(a) || 1));

export function noseOf({ yaw, pitch }: Pick<Craft, "yaw" | "pitch">): Vec {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
}

/** The turn and the height that point the nose along `way`. */
export function aim(way: Vec): { readonly yaw: number; readonly pitch: number } {
  const [x, y, z] = unit(way);
  return { yaw: Math.atan2(-x, -z), pitch: Math.max(-STEEPEST, Math.min(STEEPEST, Math.asin(y))) };
}

/** The short way round from one angle to another. */
export function turnTo(from: number, to: number): number {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
}

const toward = (from: number, to: number, rate: number, dt: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));

/** One step of free flight. */
export function fly(craft: Craft, helm: Helm, bodies: readonly Body[], dt: number): Craft {
  const yawing = toward(craft.yawing, -helm.right * TURN, ANSWER, dt);
  const pitching = toward(craft.pitching, helm.up * TURN * 0.8, ANSWER, dt);
  const yaw = craft.yaw + yawing * dt;
  const pitch = Math.max(-STEEPEST, Math.min(STEEPEST, craft.pitch + pitching * dt));
  const nose = noseOf({ yaw, pitch });
  const burning = helm.thrust ? craft.burning + dt : 0;

  let velocity = times(craft.velocity, Math.exp(-(helm.thrust ? DRAG : DRIFT_DRAG) * dt));
  if (helm.thrust) {
    velocity = add(velocity, nose, (PUSH + (PUSH_LATER - PUSH) * Math.min(1, burning / LATER)) * dt);
    const swing = 1 - Math.exp(-GRIP * dt);
    velocity = add(times(velocity, 1 - swing), nose, size(velocity) * swing);
  }

  for (const body of bodies) {
    const away = sub(craft.at, body.at);
    const far = size(away);
    if (far > body.radius * REACH || far === 0) continue;
    const out = times(away, 1 / far);
    velocity = add(velocity, out, -PULL * (body.radius / far) ** 2 * dt);
    // The last stretch is soft: the nearer the ground, the more of the fall is taken away.
    const height = far - body.radius - HOVER;
    const falling = -dot(velocity, out);
    const allowed = Math.max(0, height) * 1.6;
    if (falling > allowed) velocity = add(velocity, out, falling - allowed);
    if (height < 0) velocity = add(velocity, out, Math.min(-height * 2, 30) * dt * 4);
  }
  return { at: add(craft.at, velocity, dt), velocity, yaw, pitch, yawing, pitching, burning };
}

/** At a place, with nobody at the helm: come to rest and turn to face it. */
export function settle(craft: Craft, body: Body, dt: number): Craft {
  const view = aim(sub(body.at, craft.at));
  const velocity = times(craft.velocity, Math.exp(-2.2 * dt));
  const ease = 1 - Math.exp(-2.4 * dt);
  return {
    at: add(craft.at, velocity, dt),
    velocity,
    yaw: craft.yaw + turnTo(craft.yaw, view.yaw) * ease,
    pitch: craft.pitch + (view.pitch - craft.pitch) * ease,
    yawing: 0,
    pitching: 0,
    burning: 0,
  };
}

/** How far from the middle of a place the rocket stands to look at it. */
export const viewing = (body: Body): number => body.radius * 2.3 + 20;
/** Within this a visitor has arrived, and beyond the second they have left again. */
export const arrives = (body: Body): number => body.radius * 2.5 + 30;
export const leaves = (body: Body): number => body.radius * 3.2 + 60;

export interface Course {
  readonly from: Vec;
  readonly by: Vec;
  readonly to: Vec;
  readonly body: Body;
  readonly seconds: number;
}

/** How long a jump takes: the least for next door, the most right across. */
const QUICKEST = 1.5;
const SLOWEST = 3;

const along = ({ from, by, to }: Pick<Course, "from" | "by" | "to">, part: number): Vec =>
  add(add(times(from, (1 - part) ** 2), by, 2 * part * (1 - part)), to, part ** 2);

/**
 * A course to a place: it ends in front of it on its lit side, and bends round
 * whatever stands in the way.
 */
export function plot(from: Vec, body: Body, bodies: readonly Body[], sun: Vec): Course {
  const incoming = unit(sub(from, body.at));
  const side = unit(add(add(times(incoming, 0.45), sun, 0.9), [0, 1, 0], 0.12));
  const to = add(body.at, side, viewing(body));
  const middle = times(add(from, to), 0.5);
  const way = sub(to, from);
  const across = unit([way[2], 0, -way[0]]);
  let best: Vec = middle;
  let clear = -Infinity;
  for (const bend of [0, 0.35, 0.7, 1.1]) {
    for (const [up, out] of bend === 0 ? [[0, 0]] : [[1, 0], [0, 1], [0, -1], [-1, 0]]) {
      const by = add(add(middle, [0, 1, 0], up! * bend * size(way)), across, out! * bend * size(way));
      let room = Infinity;
      for (let part = 0.04; part < 1; part += 0.04) {
        const at = along({ from, by, to }, part);
        for (const one of bodies) {
          room = Math.min(room, size(sub(at, one.at)) - one.radius * 1.2);
        }
      }
      if (room > clear) [best, clear] = [by, room];
      if (room > 5) return { from, by, to, body, seconds: seconds(size(way)) };
    }
  }
  return { from, by: best, to, body, seconds: seconds(size(way)) };
}

const seconds = (distance: number): number => Math.min(SLOWEST, Math.max(QUICKEST, 1.2 + distance / 800));

/** Slow out and slow in, fastest half way. */
const ease = (part: number): number => part * part * part * (part * (part * 6 - 15) + 10);

/** Where a rocket on a course is after `time` seconds, as part of a craft, and whether it has arrived. */
export function follow(course: Course, time: number, craft: Craft, dt: number): readonly [Craft, boolean] {
  const part = Math.min(1, time / course.seconds);
  const at = along(course, ease(part));
  const ahead = along(course, Math.min(1, ease(part) + 0.02));
  // It looks where it goes, and at the end at what it came for.
  const view = aim(part > 0.72 ? sub(course.body.at, at) : sub(ahead, at));
  const swing = 1 - Math.exp(-(part > 0.72 ? 7 : 9) * dt);
  const velocity = dt > 0 ? times(sub(at, craft.at), 1 / dt) : craft.velocity;
  const done = part >= 1;
  const facing = done ? aim(sub(course.body.at, course.to)) : undefined;
  return [
    {
      at,
      velocity: done ? [0, 0, 0] : velocity,
      yaw: facing?.yaw ?? craft.yaw + turnTo(craft.yaw, view.yaw) * swing,
      pitch: facing?.pitch ?? craft.pitch + (view.pitch - craft.pitch) * swing,
      yawing: 0,
      pitching: 0,
      burning: done ? 0 : craft.burning + dt,
    },
    done,
  ];
}
