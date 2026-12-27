/**
 * The rocket in the 3D scene, flown without a browser: the light physics, the
 * soft ground, the jump, and that every place can be reached and has words.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { aim, arrives, fly, follow, leaves, noseOf, plot, settle, size, sub, turnTo, unit, viewing } from "../modules/scene/flight.js";
import { nextStop, neighbours, placeFor, PLACES, STOPS } from "../modules/scene/places.js";
import { PLACES as MAP } from "../modules/star-map.js";

const REST = { at: [0, 0, 5000], velocity: [0, 0, 0], yaw: 0, pitch: 0, yawing: 0, pitching: 0, burning: 0 };
const OFF = { right: 0, up: 0, thrust: false };
const ON = { ...OFF, thrust: true };
const SUN = unit([-0.55, 0.42, 0.72]);

/** Fly for some seconds and return every step. */
function flight(craft, helm, bodies, seconds, dt = 1 / 60) {
  const steps = [craft];
  for (let time = 0; time < seconds; time += dt) steps.push(fly(steps.at(-1), typeof helm === "function" ? helm(steps.at(-1)) : helm, bodies, dt));
  return steps;
}

test("the engine pushes along the nose, and a rocket let go drifts to rest", () => {
  const burnt = flight(REST, ON, [], 3).at(-1);
  assert.ok(burnt.velocity[2] < -60 && Math.abs(burnt.velocity[0]) < 1e-9);
  const later = flight(burnt, OFF, [], 1).at(-1);
  assert.ok(size(later.velocity) > 20, "it drifts on at first");
  assert.ok(size(flight(burnt, OFF, [], 9).at(-1).velocity) < 0.5, "and comes to rest");
});

test("it has a top speed, and flies the same at any frame rate", () => {
  const fast = flight(REST, ON, [], 25).at(-1);
  assert.ok(size(fast.velocity) > 180 && size(fast.velocity) < 270, `${size(fast.velocity)}`);
  const [slow, quick] = [flight(REST, { right: 0.3, up: 0.1, thrust: true }, [], 5, 1 / 30).at(-1), flight(REST, { right: 0.3, up: 0.1, thrust: true }, [], 5, 1 / 120).at(-1)];
  assert.ok(size(sub(slow.at, quick.at)) < size(sub(quick.at, REST.at)) * 0.04);
});

test("right is right and up is up, and the nose never tips over", () => {
  const turned = flight(REST, { right: 1, up: 0, thrust: false }, [], 1).at(-1);
  assert.ok(noseOf(turned)[0] > 0.5);
  const raised = flight(REST, { right: 0, up: 1, thrust: false }, [], 20).at(-1);
  assert.ok(raised.pitch > 1.2 && raised.pitch < Math.PI / 2);
});

test("nobody can crash: at full speed into every place, the rocket stays over the ground", () => {
  for (const place of PLACES) {
    for (const from of [[1, 0, 0], [0, 1, 0], [-0.6, 0.2, 0.8]]) {
      const start = { ...REST, at: place.at.map((one, axis) => one + unit(from)[axis] * 600) };
      const steps = flight(start, (craft) => {
        const want = aim(sub(place.at, craft.at));
        return { right: -Math.max(-1, Math.min(1, turnTo(craft.yaw, want.yaw) * 4)), up: Math.max(-1, Math.min(1, (want.pitch - craft.pitch) * 4)), thrust: true };
      }, [place], 14);
      const nearest = Math.min(...steps.map(({ at }) => size(sub(at, place.at))));
      assert.ok(nearest > place.radius * 1.04, `${place.id}: ${nearest} of ${place.radius}`);
      assert.ok(nearest < arrives(place), `${place.id}: never arrived`);
    }
  }
});

test("near a world a drifting rocket is pulled in, and far away it is not", () => {
  const world = { at: [0, 0, 0], radius: 50 };
  assert.ok(size(flight({ ...REST, at: [0, 0, 150] }, OFF, [world], 6).at(-1).at) < 145);
  assert.equal(size(flight({ ...REST, at: [0, 0, 400] }, OFF, [world], 6).at(-1).at), 400);
});

test("at a place it comes to rest and turns to face it", () => {
  const place = PLACES[1];
  let craft = { ...REST, at: place.at.map((one, axis) => one + [90, 30, 60][axis]), velocity: [20, 0, 5], yaw: 2, pitch: -1 };
  for (let step = 0; step < 300; step += 1) craft = settle(craft, place, 1 / 60);
  assert.ok(size(craft.velocity) < 0.01);
  const toward = unit(sub(place.at, craft.at));
  assert.ok(toward.reduce((sum, one, axis) => sum + one * noseOf(craft)[axis], 0) > 0.999);
});

test("a jump from any place to any other ends in front of it, within 3 seconds, through nothing", () => {
  for (const from of PLACES) {
    const start = plot([0, 400, 900], from, PLACES, SUN).to;
    for (const to of PLACES) {
      if (from === to) continue;
      const course = plot(start, to, PLACES, SUN);
      assert.ok(course.seconds >= 1.5 && course.seconds <= 3);
      let craft = { ...REST, at: start };
      let done = false;
      for (let time = 0; !done; time += 1 / 60) {
        [craft, done] = follow(course, time, craft, 1 / 60);
        for (const one of PLACES) assert.ok(size(sub(craft.at, one.at)) > one.radius, `${from.id} to ${to.id} goes through ${one.id}`);
      }
      assert.ok(Math.abs(size(sub(craft.at, to.at)) - viewing(to)) < 0.01);
      assert.ok(noseOf(craft).reduce((sum, one, axis) => sum + one * unit(sub(to.at, craft.at))[axis], 0) > 0.95, `${to.id} is not ahead`);
    }
  }
});

test("where a jump ends is an arrival, at that place and no other", () => {
  for (const place of PLACES) {
    assert.ok(viewing(place) < arrives(place) && arrives(place) < leaves(place));
    const { to } = plot([0, 500, 900], place, PLACES, SUN);
    const near = PLACES.filter((one) => size(sub(to, one.at)) < arrives(one));
    assert.deepEqual(near.map(({ id }) => id), [place.id]);
  }
});

test("Next stop goes past every stop once and comes home", () => {
  let place = PLACES[0];
  const seen = new Set();
  do {
    seen.add(place.id);
    place = nextStop(place);
  } while (place !== PLACES[0] && seen.size < 50);
  assert.equal(seen.size, STOPS.length);
  assert.equal(nextStop(PLACES.find(({ id }) => id === "stop-iu")).id, "skills");
});

test("the stars of the career are joined from today to education", () => {
  const line = PLACES.filter(({ of }) => of === "experience");
  assert.equal(line.length, 7);
  assert.equal(neighbours(line[0]).later, undefined);
  assert.equal(neighbours(line[0]).earlier, line[1]);
  assert.equal(neighbours(line[6]).earlier, undefined);
});

test("every place has its words on the plain page, and every link of the star map a place", () => {
  const html = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
  for (const { id, from } of PLACES) assert.ok(html.includes(`id="${from}"`), `${id}: no #${from} on the page`);
  const base = "https://bailey-forbes.com/home/";
  for (const { name, href, inside } of MAP.flatMap((one) => [one, ...(one.inside ?? [])])) {
    if (href !== "/projects/") assert.ok(placeFor(href, base), `${name}: ${href}`);
  }
  assert.equal(placeFor("/projects/keyquorum/#live-lab", base), undefined, "a lab is on the project's own page");
  assert.equal(placeFor("/bailey-forbes-resume.pdf", base), undefined);
});
