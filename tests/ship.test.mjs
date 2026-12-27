/** The rocket between the places on the home page: how it turns, burns and lands. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { burns, drop, headingOf, lean } from "../modules/ship.js";
import { onLine } from "../modules/rocket.js";

const STEPS = Array.from({ length: 101 }, (_, step) => step / 100);

test("it leaves nose first and lands upright", () => {
  for (const heading of [180, -180, 150, -120]) {
    assert.equal(lean(0, heading), heading);
    for (const done of STEPS.filter((one) => one >= 0.7)) assert.equal(Math.abs(lean(done, heading)), 0);
  }
});

test("it turns round once, and never back", () => {
  const angles = STEPS.map((done) => lean(done, 180));
  assert.ok(angles.every((angle, index) => index === 0 || angle <= angles[index - 1]));
});

test("a heading is measured from straight up", () => {
  assert.equal(headingOf({ x: 0, y: 0 }, { x: 0, y: -1 }), 0);
  assert.equal(headingOf({ x: 0, y: 0 }, { x: 1, y: 0 }), 90);
  assert.equal(Math.abs(headingOf({ x: 0, y: 0 }, { x: 0, y: 1 })), 180);
});

test("the engine is off before it leaves, while it turns, and on the ground", () => {
  for (const done of [0, 0.42, 0.5, 0.6, 0.7, 1]) assert.equal(burns(done), false, `at ${done}`);
  for (const done of [0.01, 0.39, 0.73, 0.99]) assert.equal(burns(done), true, `at ${done}`);
});

test("the horizon is highest in the middle and has dropped its whole height at the edges", () => {
  assert.equal(drop(0.5, 80), 0);
  assert.equal(drop(0, 80), 80);
  assert.equal(drop(1, 80), 80);
  assert.ok(drop(0.2, 80) > drop(0.3, 80));
});

test("on the career's constellation the rocket is on the line between two stars", () => {
  const dots = [{ x: 10, y: 0 }, { x: 30, y: 100 }, { x: 20, y: 200 }];
  assert.deepEqual(onLine(dots, 0), [10, 0]);
  assert.equal(onLine(dots, 50)[0], 20);
  assert.ok(onLine(dots, 50)[1] < 0, "going up it leans to the left, where the star above is");
  assert.equal(onLine(dots, 150)[0], 25);
  assert.deepEqual(onLine(dots, 900), [20, 0]);
  assert.deepEqual(onLine([], 5), [0, 0]);
});

test("every route on the home page ends on the ground, and one of the two shows at any width", () => {
  const html = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
  const voyages = html.split("data-voyage").slice(1);
  assert.equal(voyages.length, 3);
  for (const voyage of voyages) {
    const routes = [...voyage.matchAll(/<path class="(route-(?:wide|narrow))" data-route d="([^"]+)"/g)].slice(0, 2);
    assert.deepEqual(routes.map(([, kind]) => kind), ["route-wide", "route-narrow"]);
    for (const [, , d] of routes) assert.ok(Number(d.trim().split(/[\s,]+/).at(-1)) >= 97, d);
  }
});
