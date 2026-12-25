/**
 * The rocket's flight, frame by frame and without a browser. step() is the
 * whole of its physics: the rocket on the home page and the small ones beside the
 * project timelines all move by it. Pixels count down the page, so a flight up
 * goes to a smaller number.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { step } from "../modules/rocket.js";

const source = readFileSync(new URL("../modules/rocket.js", import.meta.url), "utf8");

/** A limit as the file sets it, read from its text because nothing else needs it exported. */
const limit = (name) => Number((new RegExp(`const ${name} = ([\\d.e]+);`).exec(source) ?? assert.fail(`no ${name} in modules/rocket.js`))[1]);
const TOP_SPEED = limit("TOP_SPEED");
const PULL = limit("PULL");
const BRAKE = limit("BRAKE");

const FRAMES_A_SECOND = [30, 60, 120];
/** What rounding may add to a limit. */
const HAIR = 1e-6;

/** Three seconds of a flight, from a place and a speed: where the rocket is and how fast it goes, in every frame. */
function flight(start, goal, rate) {
  const frames = [start];
  while (frames.length <= 3 * rate) {
    const [at, speed] = frames.at(-1);
    frames.push(step(at, goal, speed, 1 / rate));
  }
  return frames;
}

/** Every flight of 1 to 700 pixels from rest, down and up. */
function* flightsFromRest() {
  for (const rate of FRAMES_A_SECOND) {
    for (let pixels = 1; pixels <= 700; pixels += 1) {
      for (const goal of [pixels, -pixels]) yield { goal, rate, frames: flight([0, 0], goal, rate) };
    }
  }
}

/** The flights that fail a check, by name. */
const failing = (flights, fails) => flights.filter(fails).map(({ goal, rate }) => `to ${goal} px at ${rate} frames a second`).toArray();

/** The loop in the file calls the rocket arrived when it is this near and this slow, and puts it on its stop. */
const arrived = (goal) => ([at, speed]) => Math.abs(goal - at) < 0.5 && Math.abs(speed) < 8;

/** Whether a flight does not end at its goal, or leaves it again after arriving. */
function strays({ goal, frames }) {
  const first = frames.findIndex(arrived(goal));
  return first < 0 || !frames.slice(first).every(arrived(goal)) || Math.abs(goal - frames.at(-1)[0]) > 0.01;
}

test("from rest, the rocket reaches its stop within three seconds and stops there", () => {
  assert.deepEqual(failing(flightsFromRest(), strays), []);
});

test("the rocket never passes its stop by more than a pixel", () => {
  const passes = ({ goal, frames }) => frames.some(([at]) => (at - goal) * Math.sign(goal) > 1);
  assert.deepEqual(failing(flightsFromRest(), passes), []);
});

test("the rocket never goes faster than its top speed", () => {
  const speeds = ({ rate, frames }) =>
    frames.some(([at, speed], n) => Math.abs(speed) > TOP_SPEED + HAIR || Math.abs(at - (frames[n - 1] ?? frames[n])[0]) > TOP_SPEED / rate + HAIR);
  assert.deepEqual(failing(flightsFromRest(), speeds), []);
});

test("the rocket starts gently: from a standstill, and gaining no more speed than it can pull", () => {
  const jerks = ({ rate, frames }) => frames.some(([, speed], n) => Math.abs(speed) > (PULL * n) / rate + HAIR);
  assert.deepEqual(failing(flightsFromRest(), jerks), []);
});

test("a stop picked half way changes the rocket's course without a jump", () => {
  // Half way down 600 pixels at full speed, and half way up. Then to every
  // stop there may be: back, on, and so close ahead that it has to come back.
  function* redirected() {
    for (const rate of FRAMES_A_SECOND) for (const way of [1, -1]) {
      const half = flight([0, 0], way * 600, rate).find(([at]) => Math.abs(at) >= 300);
      for (let goal = -100; goal <= 700; goal += 10) yield { goal: way * goal, rate, frames: flight(half, way * goal, rate) };
    }
  }
  const jumps = ({ rate, frames }) =>
    frames.slice(1).some(([at, speed], n) => Math.abs(at - frames[n][0]) > TOP_SPEED / rate + HAIR || Math.abs(speed - frames[n][1]) > (2 * BRAKE) / rate + HAIR);
  assert.deepEqual(failing(redirected(), jumps), []);
  assert.deepEqual(failing(redirected(), strays), []);
});
