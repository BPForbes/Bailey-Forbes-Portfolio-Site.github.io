import assert from "node:assert/strict";
import { test } from "node:test";

import { acceptableEvents, majorVersionEvents, promotionEvents } from "../scripts/lib/newsletter.mjs";

const repo = "BPForbes/Bailey-Forbes-Flinstone";
const pull = (number, head, base, mergedAt, extra = {}) => ({
  number,
  title: `PR ${number}`,
  html_url: `https://github.com/${repo}/pull/${number}`,
  merged_at: mergedAt,
  head: { ref: head, repo: { full_name: repo } },
  base: { ref: base },
  ...extra,
});

test("promotion events are develop -> main merges after the last sync only", () => {
  const pulls = [
    pull(371, "develop", "main", "2026-10-12T10:00:00Z"),
    pull(370, "develop", "main", "2026-09-01T10:00:00Z"),
    pull(369, "feature/x", "main", "2026-10-12T11:00:00Z"),
    pull(368, "feature/y", "develop", "2026-10-12T12:00:00Z"),
    pull(367, "develop", "main", null),
    pull(380, "claude/promote", "main", "2026-10-13T10:00:00Z", { title: "Promote develop to main: netlab" }),
    pull(381, "claude/other", "main", "2026-10-13T11:00:00Z", { title: "Docs: how we promote develop" }),
  ];
  const events = promotionEvents({
    projectId: "flinstone",
    repo,
    defaultBranch: "main",
    pulls,
    sinceIso: "2026-10-01T00:00:00Z",
  });
  assert.deepEqual(events.map((event) => event.id), [`promotion:${repo}#371`, `promotion:${repo}#380`]);
  assert.equal(events[0].href, `https://github.com/${repo}/pull/371`);
  assert.equal(events[0].date, "2026-10-12");
});

test("no window means nothing old is announced", () => {
  const pulls = [pull(371, "develop", "main", "2026-10-12T10:00:00Z")];
  assert.deepEqual(
    promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: undefined }),
    [],
  );
});

test("a fork's develop branch is not a promotion", () => {
  const pulls = [pull(372, "develop", "main", "2026-10-12T10:00:00Z", { head: { ref: "develop", repo: { full_name: "someone/fork" } } })];
  assert.deepEqual(
    promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: "2026-10-01T00:00:00Z" }),
    [],
  );
});

test("a custom promotion branch is honoured", () => {
  const pulls = [pull(5, "release", "main", "2026-10-12T10:00:00Z")];
  const events = promotionEvents({
    projectId: "qpu",
    repo,
    defaultBranch: "main",
    pulls,
    sinceIso: "2026-10-01T00:00:00Z",
    promotionBranch: "release",
  });
  assert.equal(events.length, 1);
});

test("major events fire only for a new A.0.0", () => {
  const previous = {
    flinstone: { latestVersion: "5.2.2", repository: repo },
    keyquorum: { latestVersion: "0.1.0" },
    qpu: { latestVersion: "1.4.0" },
  };
  const current = {
    flinstone: { latestVersion: "6.0.0", repository: repo },
    keyquorum: { latestVersion: "0.2.0" },
    qpu: { latestVersion: "2.0.1" },
    "homework-central": { latestVersion: "1.0.0" },
  };
  const events = majorVersionEvents(previous, current, "2026-12-02");
  assert.deepEqual(events.map((event) => event.id), ["major:flinstone:6.0.0"]);
  assert.equal(events[0].href, `https://github.com/${repo}`);
});

test("an unchanged major or a prerelease is not announced", () => {
  assert.deepEqual(majorVersionEvents({ a: { latestVersion: "6.0.0" } }, { a: { latestVersion: "6.0.0" } }, "2026-12-02"), []);
  assert.deepEqual(majorVersionEvents({ a: { latestVersion: "5.2.2" } }, { a: { latestVersion: "6.0.0-rc.1" } }, "2026-12-02"), []);
});

test("events with bad ids, foreign links or duplicates are dropped", () => {
  const good = { id: "major:flinstone:6.0.0", kind: "major", project: "flinstone", title: "x", href: "https://github.com/BPForbes/x", date: "2026-12-02" };
  const events = acceptableEvents([
    good,
    { ...good },
    { ...good, id: "bad id with spaces" },
    { ...good, id: "other", href: "https://evil.example/" },
    { ...good, id: "empty", title: "" },
  ]);
  assert.deepEqual(events.map((event) => event.id), ["major:flinstone:6.0.0"]);
});
