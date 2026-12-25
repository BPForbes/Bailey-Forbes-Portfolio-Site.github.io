// The rules behind the opened-up computer (src/objects/machine.ts): the order of
// work is the one of Flinstone's queue, and a missing driver stops its signals only.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  add, ahead, arrived, CARD, cardAt, CLOCK, COLUMNS, DISK, DRIVER, emptyQueue, JOBS, kept, KEYBOARD, LANE_AT, LANE_TOP, laneAt, laneOf,
  LANES, lost, move, NETWORK, PART_TOP, PARTS, placeAlong, placed, plugged, pressed, route, SCREEN, SCREEN_COLUMNS, SCREEN_ROWS, shown,
  stopped, take,
} from "../modules/objects/machine-rules.js";

const [WATCHDOG, DISPLAY, MEMORY, NET, CHECKPOINT] = JOBS.map((_, i) => i);
const full = () => {
  const queue = emptyQueue();
  JOBS.forEach((job, i) => add(queue, i, job.lane));
  return queue;
};
const drain = (queue) => {
  const order = [];
  for (let job = take(queue); job !== null; job = take(queue)) order.push(job);
  return order;
};

test("the lanes are the four layers of the kernel's queue, most urgent first", () => {
  assert.deepEqual([...LANES], ["Urgent", "Normal", "Background", "Idle"]);
  assert.equal(LANE_AT.length, LANES.length);
  for (const job of JOBS) assert.ok(job.lane >= 0 && job.lane < LANES.length);
});

test("the most urgent lane goes first, and the oldest first within a lane", () => {
  assert.deepEqual(drain(full()), [WATCHDOG, DISPLAY, MEMORY, NET, CHECKPOINT]);
  assert.equal(take(emptyQueue()), null);
});

test("moved work joins the end of its new lane, and keeps its place in its own", () => {
  const queue = full();
  assert.equal(move(queue, CHECKPOINT, 0), true);
  assert.deepEqual(queue[0], [WATCHDOG, CHECKPOINT]);
  assert.equal(move(queue, MEMORY, 2), false);
  assert.deepEqual(queue[2], [MEMORY, NET]);
  assert.equal(move(queue, MEMORY, 4), false);
  assert.deepEqual(drain(queue), [WATCHDOG, CHECKPOINT, DISPLAY, MEMORY, NET]);
  assert.equal(move(queue, MEMORY, 1), false);
});

test("a card in somebody's hand is not taken, and no card is in the queue twice", () => {
  const queue = full();
  assert.equal(take(queue, WATCHDOG), DISPLAY);
  assert.equal(laneOf(queue, WATCHDOG), 0);
  add(queue, WATCHDOG, 3);
  assert.equal(queue.flat().filter((job) => job === WATCHDOG).length, 1);
});

test("what is said of a moved card is what will happen", () => {
  const queue = full();
  for (let job = 0; job < JOBS.length; job++) {
    for (let lane = 0; lane < LANES.length; lane++) {
      move(queue, job, lane);
      const before = ahead(queue, job);
      assert.equal(drain(queue.map((one) => [...one])).indexOf(job), before);
      assert.match(placed(queue, job), before === 0 ? /goes next\.$/ : before === 1 ? / 1 card goes first\.$/ : / \d cards go first\.$/);
    }
  }
});

test("pressing a card takes it through every lane and home again", () => {
  let lane = 3;
  const seen = [];
  for (let i = 0; i < LANES.length; i++) seen.push((lane = pressed(lane)));
  assert.deepEqual(seen, [2, 1, 0, 3]);
});

test("a signal goes from its part to the processor, and the same way back", () => {
  PARTS.forEach((_, part) => {
    const [up, down] = [route(part, true), route(part, false)];
    assert.deepEqual(up.points[0], { x: COLUMNS[part], y: PART_TOP });
    assert.deepEqual([...down.points].reverse(), [...up.points]);
    assert.equal(up.long, down.long);
    for (const way of [up, down]) {
      assert.ok(way.from > 0 && way.from < way.to && way.to < way.long);
      const ends = [placeAlong(way.points, way.from).y, placeAlong(way.points, way.to).y].sort((a, b) => a - b);
      assert.deepEqual(ends, [DRIVER.top, DRIVER.bottom]);
      assert.deepEqual(placeAlong(way.points, way.long + 50), way.points.at(-1));
    }
  });
});

test("without its driver a signal never gets past the gap, and one that is past it goes on", () => {
  for (const up of [true, false]) {
    const way = route(DISK, up);
    const ride = (out) => {
      let gone = 0;
      while (gone < way.long && !stopped(way, gone, out)) gone += 250 / 120;
      return gone;
    };
    assert.ok(ride(false) >= way.long);
    assert.ok(ride(true) < way.to);
    assert.equal(stopped(way, (way.from + way.to) / 2, true), true);
    assert.equal(stopped(way, way.to + 1, true), false);
  }
});

test("the screen shows the last rows, and what is kept shows the same", () => {
  assert.deepEqual(shown(""), [""]);
  assert.deepEqual(shown("hello"), ["hello", ""]);
  let [all, short] = ["", ""];
  for (let i = 0; i < 60; i++) {
    all += "hello"[i % 5];
    short = kept(short + "hello"[i % 5]);
    assert.deepEqual(shown(short), shown(all));
    assert.ok(shown(all).length <= SCREEN_ROWS && short.length <= SCREEN_ROWS * SCREEN_COLUMNS);
  }
});

test("every card has its place inside its lane, however many there are", () => {
  for (let count = 1; count <= JOBS.length; count++) {
    for (let place = 0; place < count; place++) {
      const y = cardAt(place, count);
      assert.ok(y - CARD.height / 2 >= LANE_TOP && y + CARD.height / 2 <= 236);
      if (place > 0) assert.ok(y < cardAt(place - 1, count));
    }
  }
  LANE_AT.forEach((x, lane) => assert.equal(laneAt(x, 150), lane));
  assert.equal(laneAt(300, 500), null);
});

test("what is said names the part and does not claim more than happened", () => {
  assert.match(arrived("block"), /512 bytes/);
  assert.match(lost("letter", "H"), /never reached the kernel/);
  assert.match(lost("echo", "H"), /The kernel has your H, but the screen’s driver is out/);
  for (const part of [KEYBOARD, SCREEN, DISK, NETWORK, CLOCK]) {
    assert.match(plugged(part, true), /is out\..*everything else goes on\.$/);
    assert.match(plugged(part, false), /works again\.$/);
  }
});
