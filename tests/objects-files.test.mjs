// The rules behind Flinstone's "Files on the disk" (src/objects/files.ts): what
// happens to the papers, the folders and the volume's clusters. They follow
// kernel/core/vfs/fat32_host_files.c.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACTS, chainOf, CLUSTER, CLUSTERS, clustersFor, describe, EMPTY, entryOf, folderOf, idleNext, PAPERS, perform, performAll, placeFor, START,
} from "../modules/objects/files-rules.js";

const [PLAN, TODO, SCHEDULE] = [0, 1, 2];
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Everything that has to hold, whatever was done before. */
function check(desk) {
  assert.equal(desk.table.length, CLUSTERS);
  const used = new Set();
  for (const entry of desk.root) {
    const chain = chainOf(desk, entry.file);
    assert.equal(chain.length, Math.ceil(PAPERS[entry.file].bytes / CLUSTER), entry.name);
    assert.equal(desk.table[chain.at(-1)], "end");
    for (const at of chain) {
      assert.ok(!used.has(at), `cluster ${at} belongs to two files`);
      used.add(at);
    }
    assert.match(entry.name, /^[A-Z]{1,8}\.[A-Z]{1,3}$/);
  }
  desk.table.forEach((link, at) => assert.equal(link !== "free", used.has(at), `cluster ${at} is lost`));
  assert.equal(new Set(desk.root.map((entry) => entry.name)).size, desk.root.length);
}

test("a file takes as many clusters as its size needs, and at least one", () => {
  assert.deepEqual([1, 512, 513, 1900, 300, 3100].map(clustersFor), [1, 1, 2, 4, 1, 7]);
});

test("every name fits the volume as it is: eight letters, a dot and three more", () => {
  // A longer name would be numbered, and storing it again would not replace the old copy.
  for (const { name } of PAPERS) assert.match(name, /^[a-z]{1,8}\.[a-z]{3}$/);
  assert.equal(entryOf(START, SCHEDULE).name, "SCHEDULE.TXT");
});

test("storing fills the lowest free clusters, so a file can lie in two parts", () => {
  check(START);
  assert.deepEqual(chainOf(START, TODO), [4]);
  assert.deepEqual(chainOf(START, SCHEDULE), [0, 1, 2, 3, 5, 6, 7]);
  assert.equal(START.table[3], 5);
  const place = placeFor(START, PLAN);
  const reply = perform(START, "store", PLAN);
  assert.deepEqual(place, [8, 9, 10, 11]);
  assert.deepEqual(chainOf(reply.desk, PLAN), place);
  assert.equal(reply.note, "plan.txt is 1,900 bytes. That takes 4 blocks of 512. This is a copy: the paper stays in its folder.");
});

test("storing is a copy, and taking the copy off leaves the paper", () => {
  const stored = perform(START, "store", PLAN).desk;
  assert.deepEqual(stored.inside, START.inside);
  const gone = perform(stored, "free", PLAN);
  check(gone.desk);
  assert.deepEqual(gone.desk, START);
  assert.equal(entryOf(gone.desk, PLAN), undefined);
  assert.equal(gone.note, "The 4 blocks of PLAN.TXT are free again. The paper is still in the desk folder.");
});

test("a file stored again gets its new clusters before the old ones are free", () => {
  const { desk, ok } = perform(START, "store", SCHEDULE);
  assert.ok(ok);
  check(desk);
  assert.deepEqual(chainOf(desk, SCHEDULE), [8, 9, 10, 11, 12, 13, 14]);
  assert.equal(desk.root.length, 2);
  assert.equal(entryOf(desk, SCHEDULE).name, "SCHEDULE.TXT");
});

test("a paper goes to the other folder and back, and the volume does not notice", () => {
  const there = perform(START, "move", SCHEDULE);
  assert.equal(folderOf(there.desk, SCHEDULE), "team");
  assert.equal(there.desk.table, START.table);
  assert.match(there.note, /now in the team folder\. Its copy on the volume does not change/);
  assert.deepEqual(perform(there.desk, "move", SCHEDULE).desk, START);
});

test("what cannot be done changes nothing", () => {
  const none = perform(START, "free", PLAN);
  assert.equal(none.ok, false);
  assert.deepEqual(none.desk, START);
  const full = { ...EMPTY, table: EMPTY.table.map((_, at) => (at < 29 ? "end" : "free")) };
  assert.deepEqual(placeFor(full, PLAN), []);
  const reply = perform(full, "store", PLAN);
  assert.equal(reply.ok, false);
  assert.deepEqual(reply.desk, full);
});

test("a folder and the volume say what they hold", () => {
  assert.equal(describe(START, "desk"), "The desk folder holds 3 papers: plan.txt, todo.txt, schedule.txt.");
  assert.equal(describe(START, "team"), "The team folder is empty.");
  assert.equal(describe(START, "volume"), "The volume holds 2 files. 8 of its 32 blocks are in use.");
});

test("anything in any order keeps the desk in one piece", () => {
  const random = seeded(7);
  let desk = START;
  for (let i = 0; i < 4000; i++) {
    const act = ACTS[Math.floor(random() * ACTS.length)];
    const file = Math.floor(random() * PAPERS.length);
    const reply = perform(desk, act, file);
    assert.equal(reply.ok, act !== "free" || entryOf(desk, file) !== undefined);
    assert.ok(reply.note.length < 130, reply.note);
    desk = reply.desk;
    check(desk);
  }
});

test("left alone it only does what works, takes turns, and never empties the volume", () => {
  const random = seeded(3);
  const seen = new Set();
  let [desk, last] = [START, null];
  assert.deepEqual(idleNext(desk, last, random), ["store", PLAN]);
  for (let i = 0; i < 2000; i++) {
    const [act, file] = idleNext(desk, last, random);
    assert.notEqual(file, last);
    const reply = perform(desk, act, file);
    assert.ok(reply.ok);
    assert.ok(reply.desk.root.length > 0);
    seen.add(act);
    [desk, last] = [reply.desk, file];
  }
  assert.equal(seen.size, ACTS.length);
  assert.equal(performAll(START, []), START);
});
