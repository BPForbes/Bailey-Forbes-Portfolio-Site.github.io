// The rules behind the file history (src/objects/history-rules.ts), against what
// KeyQuorum does: src/file_history/merge.rs, policy.rs and resolve.rs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { changes, createHistory, LINES, mergeText, WORDINGS } from "../modules/objects/history-rules.js";

const BASE = ["a", "b", "c", "d", "e"];
const withLines = (lines) => BASE.map((line, i) => lines[i] ?? line);

test("changes to different lines combine, next to each other or not", () => {
  assert.deepEqual(mergeText(BASE, withLines({ 0: "A" }), withLines({ 4: "E" })), { kind: "clean", text: ["A", "b", "c", "d", "E"] });
  assert.deepEqual(mergeText(BASE, withLines({ 2: "C" }), withLines({ 1: "B", 3: "D" })), { kind: "clean", text: ["a", "B", "C", "D", "e"] });
});

test("changes to the same line stop the merge", () => {
  assert.deepEqual(mergeText(BASE, withLines({ 2: "C" }), withLines({ 2: "X" })), { kind: "conflict", lines: [2] });
  assert.deepEqual(mergeText(BASE, withLines({ 1: "B", 2: "C" }), withLines({ 2: "X", 3: "D" })), { kind: "conflict", lines: [2] });
  assert.deepEqual(mergeText(BASE, withLines({ 0: "A", 4: "E" }), withLines({ 0: "X", 2: "C", 4: "Y" })), { kind: "conflict", lines: [0, 4] });
});

test("the very same change on both sides is one change, but only when all of it is the same", () => {
  assert.deepEqual(mergeText(BASE, withLines({ 2: "C" }), withLines({ 2: "C" })), { kind: "clean", text: ["a", "b", "C", "d", "e"] });
  assert.equal(mergeText(BASE, withLines({ 1: "B", 2: "C" }), withLines({ 2: "C" })).kind, "conflict");
});

test("lines that were changed together are one change", () => {
  assert.deepEqual(changes(BASE, withLines({ 0: "A", 1: "B", 4: "E" })), [
    { start: 0, end: 2, lines: ["A", "B"] },
    { start: 4, end: 5, lines: ["E"] },
  ]);
});

test("a check-in is signed but not trusted, and a second person's makes a fork", () => {
  const file = createHistory();
  assert.match(file.edit(0, 1), /Oksana changed line 2 and checked in R2.*file checkin\)/);
  assert.equal(file.forked, false);
  assert.match(file.edit(1, 3), /R3.*two heads.*file import/);
  assert.equal(file.forked, true);
  assert.deepEqual(file.revisions.map((one) => [one.n, one.signed, one.trusted]), [[1, true, true], [2, true, false], [3, true, false]]);
  assert.equal(file.shareable.n, 1);
});

test("a clean merge is a new revision that is trusted only once it is signed", () => {
  const file = createHistory();
  file.edit(0, 1);
  file.edit(1, 2);
  assert.match(file.merge(), /R4.*not trusted until.*file merge/);
  assert.deepEqual(file.revisions.at(-1).parents, [2, 3]);
  assert.deepEqual(file.sheet(0), file.sheet(1));
  assert.equal(file.sheet(0)[1], WORDINGS[1][1]);
  assert.equal(file.sheet(0)[2], WORDINGS[2][2]);
  assert.equal(file.shareable.n, 1, "sharing falls back to the last trusted revision");
  assert.match(file.sign(), /R4.*trusted.*file sign/);
  assert.equal(file.shareable.n, 4);
});

test("one person's change becomes trusted when the owner countersigns it", () => {
  const file = createHistory();
  file.edit(1, 2);
  assert.equal(file.shareable.n, 1);
  assert.match(file.sign(), /Linnea countersigned R2, Rashid’s.*file countersign\)/);
  assert.equal(file.shareable.n, 2);
  assert.match(file.sign(), /already trusted/);
  file.edit(0, 0);
  assert.match(file.sign(), /Press Merge first/);
  assert.match(file.merge(), /R2 and R3|R3 and R2/);
});

test("a stopped merge adds nothing, and keeping a side takes all of it, signed", () => {
  const file = createHistory();
  file.edit(0, 0);
  file.edit(1, 0);
  file.edit(1, 4);
  const right = [...file.sheet(1)];
  assert.match(file.merge(), /line 1, so the merge stopped/);
  assert.deepEqual(file.stopped, [0]);
  assert.equal(file.revisions.length, 4);
  assert.match(file.sign(), /Keep the left or the right/);
  assert.match(file.keep(1), /R5 is trusted.*resolve --keep right/);
  assert.deepEqual(file.sheet(0), right);
  assert.equal(file.shareable.n, 5);
  assert.deepEqual(file.stopped, []);
});

test("what cannot be done changes nothing and says why", () => {
  const file = createHistory();
  assert.match(file.merge(), /exactly two heads/);
  assert.match(file.sign(), /Nothing waits/);
  assert.match(file.keep(0), /Nothing to resolve/);
  file.edit(0, 0);
  assert.match(file.merge(), /exactly two heads/);
  assert.equal(file.revisions.length, 2);
});

test("a long history forgets its oldest revisions, but never the one that would be shared", () => {
  const file = createHistory();
  for (let round = 0; round < 30; round++) {
    file.edit(0, round % LINES);
    file.edit(1, (round + 1) % LINES);
    file.merge();
  }
  assert.ok(file.revisions.length < 30);
  assert.equal(file.shareable.n, 1);
  file.sign();
  assert.equal(file.shareable.n, 91);
  assert.match(file.reset(), /R1/);
  assert.equal(file.revisions.length, 1);
});

test("somebody who was left far behind still checks in where it can be seen", () => {
  const file = createHistory();
  for (let i = 0; i < 20; i++) file.edit(0, i % LINES);
  file.edit(1, 0);
  const [base, left, right] = file.open;
  assert.equal(base.n, 1);
  assert.equal(left.column, 20);
  assert.equal(right.column, 18);
  assert.deepEqual([file.ahead(0), file.ahead(1)], [20, 1]);
  assert.deepEqual(right.parents, [1]);
  assert.match(file.merge(), /line 1, so the merge stopped/);
});
