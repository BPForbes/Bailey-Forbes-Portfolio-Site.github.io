// The rules behind the room of computers (src/objects/room.ts): who gets what,
// and that the commands and lines are the ones Flinstone's shell uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  answerCommand, answered, answerReport, arrival, BOXES, busy, CHUNK, command, EVERYONE, fitting, FLAGS, hint, mayKeep, ME, PEOPLE, pieces,
  receivers, report, shareId, shares, targetAt, wrap,
} from "../modules/objects/room-rules.js";

const parcel = (kind, to, from = ME) => ({ kind, from, to, what: kind === "file" ? "report.txt" : "Build is ready", bytes: 1500 });

test("a private parcel reaches one member, a public one everybody but its sender", () => {
  for (let from = 0; from < PEOPLE.length; from++) {
    const all = receivers(from, EVERYONE);
    assert.equal(all.length, PEOPLE.length - 1);
    assert.ok(!all.includes(from));
    for (let to = 0; to < PEOPLE.length; to++) assert.deepEqual(receivers(from, to), to === from ? [] : [to]);
  }
});

test("a file goes in pieces of 384 bytes, and the pieces add up to the file", () => {
  assert.equal(CHUNK, 384);
  assert.deepEqual(pieces(1500), [384, 384, 384, 348]);
  assert.deepEqual(pieces(768), [384, 384]);
  assert.deepEqual(pieces(1), [1]);
  assert.deepEqual(pieces(0), []);
  const page = shares(1500);
  assert.equal(page.length, 4);
  assert.equal(page[0].from, 0);
  assert.equal(page[3].to, 1);
  page.slice(1).forEach((piece, i) => assert.equal(piece.from, page[i].to));
});

test("the commands are the shell's own", () => {
  assert.equal(command(parcel("message", 1)), "server msg -user Thandiwe Build is ready");
  assert.equal(command(parcel("message", EVERYONE)), "server msg Build is ready");
  assert.equal(command(parcel("file", 2)), "server file -user Matteo ./report.txt -vw");
  assert.equal(command(parcel("file", EVERYONE)), "server file -all ./report.txt -vw");
  assert.equal(answerCommand(true, shareId(3)), "server file accept share-1792500775-3 --server-share");
  assert.equal(answerCommand(false, shareId(3)), "server file decline share-1792500775-3");
});

test("the lines are the ones the shell prints", () => {
  assert.equal(arrival(parcel("message", 1)), "[Server Message, Oksana -> You]: Build is ready");
  assert.equal(arrival(parcel("message", EVERYONE, 2)), "[Server Message, From Matteo]: Build is ready");
  assert.equal(arrival(parcel("file", 1)), "[Server File, Oksana -> You]: report.txt");
  assert.equal(arrival(parcel("file", EVERYONE)), "[Server File, From Oksana]: report.txt");
  assert.equal(answered(true, shareId(1), "report.txt"), "[Server] saved to server_shared/report.txt");
  assert.equal(answered(false, shareId(1), "report.txt"), "[Server] declined share-1792500775-1");
});

test("a file sent with these flags may be saved by its receiver, and one without w may not", () => {
  assert.equal(mayKeep(FLAGS), true);
  assert.equal(mayKeep("-v"), false);
  assert.equal(mayKeep("-er"), false);
});

test("a long line breaks to the width of the screen and loses nothing", () => {
  assert.deepEqual(wrap("[Server Message, Oksana -> You]: Build is ready", 17), ["[Server Message,", "Oksana -> You]:", "Build is ready"]);
  for (const text of [`shell> ${command(parcel("file", 1))}`, answered(true, shareId(12), "report.txt"), "x".repeat(50), ""]) {
    for (const columns of [17, 40]) {
      const rows = wrap(text, columns);
      assert.ok(rows.every((row) => row.length <= columns), text);
      assert.equal(rows.join("").replaceAll(" ", ""), text.replaceAll(" ", ""));
    }
  }
});

test("a screen shows whole lines, the newest last, and never more than it has room for", () => {
  assert.deepEqual(fitting([["a", "b"], ["c", "d"], ["e"]], 4), ["c", "d", "e"]);
  assert.deepEqual(fitting([["a"], ["c", "d"], ["e"]], 4), ["a", "c", "d", "e"]);
  assert.deepEqual(fitting([["a"], ["b", "c", "d"]], 2), ["c", "d"]);
  assert.deepEqual(fitting([], 4), []);
});

test("a thing let go over a machine goes to that machine, and over the sender's own to nobody", () => {
  for (const [who, [left, top, width, height]] of BOXES) {
    assert.equal(targetAt(left + width / 2, top + height / 2), who === ME ? null : who);
  }
  assert.equal(targetAt(320, 130), null);
  assert.equal(targetAt(-5, -5), null);
});

test("the line of text says who got it, and who did not", () => {
  assert.match(hint("file"), /send it the file/);
  assert.match(report(parcel("message", 1)), /to Thandiwe\. Nobody else/);
  assert.match(report(parcel("message", EVERYONE)), /Thandiwe and Matteo\. The sender gets no copy/);
  assert.match(report(parcel("file", 2)), /in 4 pieces\. Matteo can accept or decline/);
  assert.match(report(parcel("file", EVERYONE)), /Thandiwe and Matteo can accept or decline/);
  assert.match(answerReport(false, 1, shareId(1)), /^Thandiwe typed “server file decline .*not kept/);
  assert.match(busy([1], "report.txt", false), /^report\.txt is still on its way/);
  assert.match(busy([1], "report.txt", true), /^Thandiwe has not answered/);
  assert.match(busy([1, 2], "report.txt", true), /^Thandiwe and Matteo have not answered/);
});
