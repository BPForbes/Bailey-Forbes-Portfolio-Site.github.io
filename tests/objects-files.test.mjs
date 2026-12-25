// The rules behind Flinstone's "Commands you can see" (src/objects/files.ts):
// what each command does to the files, the folder and the volume's clusters.
// The messages are the shell's own, from userland/command/cmd_*.c.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  chainOf, CLUSTER, CLUSTERS, clustersFor, EMPTY, entryOf, idleLine, lineFor, PAPERS, run, runAll, START, VERBS, volumeName,
} from "../modules/objects/files-rules.js";

const [PLAN, TODO, TIMES] = [0, 1, 2];
const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Everything that has to hold, whatever was run before. */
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
    assert.match(entry.name, /^[A-Z0-9~]{1,8}\.[A-Z]{1,3}$/);
  }
  desk.table.forEach((link, at) => assert.equal(link !== "free", used.has(at), `cluster ${at} is lost`));
  assert.equal(new Set(desk.root.map((entry) => entry.name)).size, desk.root.length);
  if (!desk.folder) assert.ok(!desk.inside.some(Boolean), "a file in a folder that is not there");
}

test("a file takes as many clusters as its size needs, and at least one", () => {
  assert.deepEqual([1, 512, 513, 1900, 300, 3100].map(clustersFor), [1, 1, 2, 4, 1, 7]);
});

test("a long name is cut to six letters and numbered, a short one only gets capitals", () => {
  assert.equal(volumeName("plan.txt", []), "PLAN.TXT");
  assert.equal(volumeName("timesheet.txt", []), "TIMESH~1.TXT");
  assert.equal(volumeName("timesheet.txt", ["TIMESH~1.TXT"]), "TIMESH~2.TXT");
});

test("diskput fills the lowest free clusters, so a file can lie in two parts", () => {
  check(START);
  assert.deepEqual(chainOf(START, TODO), [4]);
  assert.deepEqual(chainOf(START, TIMES), [0, 1, 2, 3, 5, 6, 7]);
  assert.equal(START.table[3], 5);
  const reply = run(START, lineFor(START, "diskput", PLAN));
  assert.deepEqual(chainOf(reply.desk, PLAN), [8, 9, 10, 11]);
  assert.deepEqual(reply.out, ["diskput: stored /desk/plan.txt on volume."]);
});

test("a file stored again gets its new clusters before the old ones are free", () => {
  const line = lineFor(START, "diskput", TIMES);
  assert.equal(line, "diskput timesheet.txt TIMESH~1.TXT");
  const { desk } = run(START, line);
  check(desk);
  assert.deepEqual(chainOf(desk, TIMES), [8, 9, 10, 11, 12, 13, 14]);
  assert.equal(desk.root.length, 2);
});

test("diskget changes nothing, and diskdel frees the clusters but leaves the file", () => {
  const got = run(START, lineFor(START, "diskget", TIMES));
  assert.deepEqual(got.desk, START);
  assert.deepEqual(got.out, ["diskget: wrote /desk/timesheet.txt"]);
  const gone = run(START, lineFor(START, "diskdel", TIMES));
  check(gone.desk);
  assert.equal(entryOf(gone.desk, TIMES), undefined);
  assert.deepEqual(gone.desk.inside, START.inside);
  assert.deepEqual(gone.out, ["diskdel: removed TIMESH~1.TXT from volume."]);
});

test("mv goes in and comes out, and the path follows", () => {
  const { desk } = run(START, "mv plan.txt team/plan.txt");
  assert.deepEqual(desk.inside, [true, false, false]);
  assert.equal(lineFor(desk, "cat", PLAN), "cat team/plan.txt");
  assert.equal(lineFor(desk, "mv", PLAN), "mv team/plan.txt plan.txt");
  assert.deepEqual(run(desk, "dir team").out, ["Files in '/desk/team':", "  plan.txt"]);
  assert.deepEqual(run(desk, "dir").out, ["Files in '/desk':", "  todo.txt", "  timesheet.txt", "  team"]);
  assert.deepEqual(run(desk, "mv team/plan.txt plan.txt").desk, START);
});

test("what cannot be done changes nothing, and says what the shell says", () => {
  const none = run(START, "rmdir team").desk;
  const full = run(START, "mv plan.txt team/plan.txt").desk;
  const wrong = [
    [START, "mkdir team", "mkdir: File exists"],
    [none, "rmdir team", "rmdir: No such file or directory"],
    [none, "mv plan.txt team/plan.txt", "mv: No such file or directory"],
    [none, "dir team", "Cannot open '/desk/team'"],
    [full, "rmdir team", "rmdir: Directory not empty"],
    [START, "diskget PLAN.TXT plan.txt", "diskget: failed (file not found or I/O error)."],
    [START, "diskdel PLAN.TXT", "diskdel: failed (file not found or protected)."],
  ];
  for (const [desk, line, says] of wrong) {
    const reply = run(desk, line);
    assert.equal(reply.ok, false, line);
    assert.deepEqual(reply.out, [says]);
    assert.deepEqual(reply.desk, desk, line);
  }
});

test("a volume with too little room refuses the file whole", () => {
  const table = EMPTY.table.map((_, at) => (at < 29 ? "end" : "free"));
  const reply = run({ ...EMPTY, table }, "diskput plan.txt plan.txt");
  assert.equal(reply.ok, false);
  assert.deepEqual(reply.desk.table, table);
});

test("every command in any order keeps the desk in one piece", () => {
  const random = seeded(7);
  let desk = START;
  for (let i = 0; i < 4000; i++) {
    const verb = VERBS[Math.floor(random() * VERBS.length)];
    const file = Math.floor(random() * PAPERS.length);
    const reply = run(desk, lineFor(desk, verb, file));
    assert.equal(reply.verb, verb);
    if (!["dir", "mkdir", "rmdir"].includes(verb)) assert.equal(reply.file, file);
    assert.ok(reply.note.length < 130, reply.note);
    assert.ok(reply.out.length <= 5, "it has to fit in the strip");
    desk = reply.desk;
    check(desk);
  }
});

test("left alone it only does what works, and never the same command twice", () => {
  const random = seeded(3);
  const seen = new Set();
  let [desk, last] = [START, null];
  assert.equal(idleLine(desk, last, random), "diskput plan.txt plan.txt");
  for (let i = 0; i < 2000; i++) {
    const reply = run(desk, idleLine(desk, last, random));
    assert.ok(reply.ok, reply.out[0]);
    assert.notEqual(reply.verb, last);
    seen.add(reply.verb);
    [desk, last] = [reply.desk, reply.verb];
  }
  assert.equal(seen.size, VERBS.length);
  assert.equal(runAll(START, []), START);
});
