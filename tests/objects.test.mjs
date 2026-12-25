// The rules behind the moving objects (src/objects/): which keys open the lock,
// and where the disk's clusters are. How they look and move is checked by eye.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRing, LINGER, opens, standing } from "../modules/objects/quorum.js";
import { armAngle, ARM, clusterAt, clusterPlace, CLUSTERS, headAt, INNER, OUTER, PIVOT } from "../modules/objects/clusters.js";

test("any two of the three keys open the lock, and one never does", () => {
  for (let set = 0; set < 8; set++) {
    const keys = [0, 1, 2].map((key) => Boolean(set & (1 << key)));
    assert.equal(opens(keys), keys.filter(Boolean).length >= 2, String(keys));
  }
});

test("a key stays in while the pointer goes on to the next, and comes out a while after it has left", () => {
  const ring = createRing(3);
  ring.point(0);
  ring.point(2);
  assert.equal(ring.pass(60), false, "the pointer is still there");
  assert.deepEqual(ring.in, [true, false, true]);
  ring.leave();
  assert.equal(ring.pass(LINGER - 0.1), false);
  assert.deepEqual(ring.in, [true, false, true]);
  assert.equal(ring.pass(0.2), true);
  assert.deepEqual(ring.in, [false, false, false]);
});

test("coming back in time keeps the keys in", () => {
  const ring = createRing(3);
  ring.point(0);
  ring.leave();
  ring.pass(LINGER / 2);
  ring.point(1);
  assert.equal(ring.pass(60), false);
  assert.deepEqual(ring.in, [true, true, false]);
});

test("a pressed key stays in until it is pressed again, with the pointer on it or not", () => {
  const ring = createRing(3);
  ring.point(1);
  ring.press(1);
  ring.leave();
  assert.equal(ring.pass(60), false);
  assert.deepEqual(ring.in, [false, true, false]);
  ring.point(1);
  ring.press(1);
  assert.deepEqual(ring.in, [false, false, false]);
});

test("the line of text says who is in and whether it is enough", () => {
  const names = ["Engineering", "Finance", "Security"];
  assert.match(standing(names, [false, true, false]), /^Finance is in\. One is never enough/);
  assert.match(standing(names, [true, false, true]), /^Engineering and Security are in\. Two of three/);
  assert.match(standing(names, [true, true, true]), /All three/);
});

test("every cluster is where the disk says it is, and the arm can reach it", () => {
  const seen = new Set();
  for (let cluster = 0; cluster < CLUSTERS; cluster++) {
    const { radius, angle } = clusterPlace(cluster);
    assert.equal(clusterAt(radius, angle), cluster);
    assert.equal(clusterAt(radius, angle - 4 * Math.PI), cluster, "however often the disk has turned");
    const head = headAt(armAngle(radius));
    assert.ok(Math.abs(Math.hypot(head.x, head.y) - radius) < 1e-9, `the arm misses cluster ${cluster}`);
    seen.add(`${radius} ${angle}`);
  }
  assert.equal(seen.size, CLUSTERS);
  assert.equal(clusterAt(INNER - 1, 0), null);
  assert.equal(clusterAt(OUTER + 1, 0), null);
  assert.ok(ARM < PIVOT[0]);
});
