const TURN = 1.15;
const STEEPEST = 1.25;
const ANSWER = 5;
const PUSH = 46;
const PUSH_LATER = 92;
const LATER = 4;
const DRAG = 0.36;
const DRIFT_DRAG = 0.75;
const GRIP = 1.9;
const PULL = 9;
const REACH = 4;
const HOVER = 6;
const add = (a, b, times2 = 1) => [a[0] + b[0] * times2, a[1] + b[1] * times2, a[2] + b[2] * times2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const size = (a) => Math.hypot(a[0], a[1], a[2]);
const times = (a, by) => [a[0] * by, a[1] * by, a[2] * by];
const unit = (a) => times(a, 1 / (size(a) || 1));
function noseOf({ yaw, pitch }) {
  return [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
}
function aim(way) {
  const [x, y, z] = unit(way);
  return { yaw: Math.atan2(-x, -z), pitch: Math.max(-STEEPEST, Math.min(STEEPEST, Math.asin(y))) };
}
function turnTo(from, to) {
  const turn = (to - from) % (2 * Math.PI);
  return turn > Math.PI ? turn - 2 * Math.PI : turn < -Math.PI ? turn + 2 * Math.PI : turn;
}
const toward = (from, to, rate, dt) => from + (to - from) * (1 - Math.exp(-rate * dt));
function fly(craft, helm, bodies, dt) {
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
    const height = far - body.radius - HOVER;
    const falling = -dot(velocity, out);
    const allowed = Math.max(0, height) * 1.6;
    if (falling > allowed) velocity = add(velocity, out, falling - allowed);
    if (height < 0) velocity = add(velocity, out, Math.min(-height * 2, 30) * dt * 4);
  }
  return { at: add(craft.at, velocity, dt), velocity, yaw, pitch, yawing, pitching, burning };
}
function settle(craft, body, dt) {
  const view = aim(sub(body.at, craft.at));
  const velocity = times(craft.velocity, Math.exp(-2.2 * dt));
  const ease2 = 1 - Math.exp(-2.4 * dt);
  return {
    at: add(craft.at, velocity, dt),
    velocity,
    yaw: craft.yaw + turnTo(craft.yaw, view.yaw) * ease2,
    pitch: craft.pitch + (view.pitch - craft.pitch) * ease2,
    yawing: 0,
    pitching: 0,
    burning: 0
  };
}
const viewing = (body) => body.radius * 2.3 + 20;
const arrives = (body) => body.radius * 2.5 + 30;
const leaves = (body) => body.radius * 3.2 + 60;
const QUICKEST = 1.5;
const SLOWEST = 3;
const along = ({ from, by, to }, part) => add(add(times(from, (1 - part) ** 2), by, 2 * part * (1 - part)), to, part ** 2);
function plot(from, body, bodies, sun) {
  const incoming = unit(sub(from, body.at));
  const side = unit(add(add(times(incoming, 0.45), sun, 0.9), [0, 1, 0], 0.12));
  const to = add(body.at, side, viewing(body));
  const middle = times(add(from, to), 0.5);
  const way = sub(to, from);
  const across = unit([way[2], 0, -way[0]]);
  let best = middle;
  let clear = -Infinity;
  for (const bend of [0, 0.35, 0.7, 1.1]) {
    for (const [up, out] of bend === 0 ? [[0, 0]] : [[1, 0], [0, 1], [0, -1], [-1, 0]]) {
      const by = add(add(middle, [0, 1, 0], up * bend * size(way)), across, out * bend * size(way));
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
const seconds = (distance) => Math.min(SLOWEST, Math.max(QUICKEST, 1.2 + distance / 800));
const ease = (part) => part * part * part * (part * (part * 6 - 15) + 10);
function follow(course, time, craft, dt) {
  const part = Math.min(1, time / course.seconds);
  const at = along(course, ease(part));
  const ahead = along(course, Math.min(1, ease(part) + 0.02));
  const view = aim(part > 0.72 ? sub(course.body.at, at) : sub(ahead, at));
  const swing = 1 - Math.exp(-(part > 0.72 ? 7 : 9) * dt);
  const velocity = dt > 0 ? times(sub(at, craft.at), 1 / dt) : craft.velocity;
  const done = part >= 1;
  const facing = done ? aim(sub(course.body.at, course.to)) : void 0;
  return [
    {
      at,
      velocity: done ? [0, 0, 0] : velocity,
      yaw: facing?.yaw ?? craft.yaw + turnTo(craft.yaw, view.yaw) * swing,
      pitch: facing?.pitch ?? craft.pitch + (view.pitch - craft.pitch) * swing,
      yawing: 0,
      pitching: 0,
      burning: done ? 0 : craft.burning + dt
    },
    done
  ];
}
export {
  add,
  aim,
  arrives,
  dot,
  fly,
  follow,
  leaves,
  noseOf,
  plot,
  settle,
  size,
  sub,
  times,
  turnTo,
  unit,
  viewing
};
