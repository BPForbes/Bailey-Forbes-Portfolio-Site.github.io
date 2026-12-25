// The rules behind the moving objects (src/objects/): which keys open the lock,
// and where the disk's clusters are. How they look and move is checked by eye.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRing, departmentOf, DEPARTMENTS, LINGER, openDepartments, opens, refusal, RULE, standing } from "../modules/objects/quorum.js";
import { blow, ground, lay, onRight, settle, WIDTH } from "../modules/objects/paper.js";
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

test("two people open their department, and two departments open the master lock, for all 512 sets of keys", () => {
  for (let set = 0; set < 512; set++) {
    const keys = Array.from({ length: 9 }, (_, key) => Boolean(set & (1 << key)));
    const open = openDepartments(keys);
    open.forEach((yes, i) => assert.equal(yes, keys.slice(i * 3, i * 3 + 3).filter(Boolean).length >= 2));
    const text = standing(keys);
    assert.equal(/master lock opens\.$/.test(text), opens(open), text);
    assert.equal(text === RULE, set === 0, text);
  }
  assert.equal(new Set(DEPARTMENTS.flatMap((d) => d.people)).size, 9);
});

test("a key counts in its own department and in no other", () => {
  for (let key = 0; key < 9; key++) {
    for (let department = 0; department < 3; department++) {
      for (let set = 0; set < 512; set++) {
        const ring = createRing(9);
        for (let other = 0; other < 9; other++) if (other !== key && set & (1 << other)) ring.press(other);
        const before = [...ring.in];
        const how = ring.put(key, department, department * 3);
        if (departmentOf(key) === department) {
          assert.equal(how, "right");
          assert.deepEqual(ring.in, before.map((yes, i) => yes || i === key));
          continue;
        }
        assert.deepEqual(ring.in, before);
        const port = ring.guests[key];
        assert.equal(how, port === null ? "full" : "wrong");
        assert.equal(port === null, before.slice(department * 3, department * 3 + 3).every(Boolean));
        if (port === null) continue;
        assert.ok(departmentOf(port) === department && !before[port]);
        ring.press(port);
        assert.equal(ring.guests[key], null, "the owner of the port comes first");
        assert.equal(ring.in[port], true);
      }
    }
  }
  assert.equal(refusal(3, 0), "Linnea’s key belongs to Finance. It doesn’t count in Engineering.");
});

test("two keys never share a port, and a key is only in one place", () => {
  const ring = createRing(9);
  assert.equal(ring.put(3, 0, 0), "wrong");
  assert.equal(ring.put(6, 0, 0), "wrong");
  assert.notEqual(ring.guests[3], ring.guests[6]);
  ring.put(3, 2, 8);
  assert.equal(departmentOf(ring.guests[3]), 2);
  ring.point(3);
  assert.equal(ring.guests[3], null);
  assert.equal(ring.in[3], true);
  ring.take(3);
  assert.equal(ring.in[3], false);
});

test("the line of text says who is in and what is still missing", () => {
  const keys = (...who) => DEPARTMENTS.flatMap((d) => d.people.map((name) => who.includes(name)));
  assert.equal(standing(keys("Yuki")), "Engineering has Yuki. It needs two people.");
  assert.equal(standing(keys("Yuki", "Ilse")), "Engineering has Yuki and Security has Ilse. Each department needs two people.");
  assert.equal(standing(keys("Yuki", "Matteo", "Ilse")), "Engineering is open. One more department opens the master lock.");
  assert.equal(standing(keys("Yuki", "Matteo", "Ilse", "Anselm")), "Engineering and Security are open, so the master lock opens.");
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

test("a sheet of paper keeps its length, stays on the pile, and goes over in the wind", () => {
  const book = Array.from({ length: 9 }, (_, i) => lay(i, i < 4 ? -1 : 1));
  const leftBefore = book.filter((leaf) => !onRight(leaf)).length;
  for (let step = 0; step < 720; step++) {
    blow(book, -1700, 0, 1 / 120);
    settle(book);
    for (const { spots } of book) {
      let long = 0;
      spots.slice(1).forEach((spot, j) => {
        long += Math.hypot(spot.x - spots[j].x, spot.z - spots[j].z);
        assert.ok(spot.z >= ground(spot.x) - 1e-6, "no sheet goes through the pages below");
      });
      assert.ok(Math.abs(long - WIDTH) < WIDTH * 0.06, `a sheet is ${long} long`);
    }
  }
  assert.ok(book.filter((leaf) => !onRight(leaf)).length > leftBefore, "the wind turned a page");
});
