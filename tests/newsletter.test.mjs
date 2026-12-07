import assert from "node:assert/strict";
import { test } from "node:test";

import {
  WORKER_MAX_EVENTS,
  acceptableEvents,
  batches,
  majorVersionEvents,
  newsletterMark,
  promotionEvents,
  withPending,
  withVersions,
} from "../scripts/lib/newsletter.mjs";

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

test("a pull request whose head repository is gone (a deleted fork) is not announced", () => {
  const pulls = [
    pull(373, "develop", "main", "2026-10-12T10:00:00Z", { head: { ref: "develop", repo: null } }),
    pull(374, "feature/z", "main", "2026-10-12T10:00:00Z", { head: { ref: "feature/z", repo: null }, body: "Newsletter: Something." }),
  ];
  assert.deepEqual(
    promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: "2026-10-01T00:00:00Z" }),
    [],
  );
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

const since = "2026-10-01T00:00:00Z";
const ids = (events) => events.map((event) => event.id);

test("newsletterMark reads the label and the Newsletter: line", () => {
  assert.deepEqual(newsletterMark({ labels: [{ name: "newsletter" }] }), { marked: true, optOut: false, summary: "" });
  assert.deepEqual(newsletterMark({ body: "Fixes boot.\n\nNewsletter: Flinstone now boots on ARM.\n" }), { marked: true, optOut: false, summary: "Flinstone now boots on ARM." });
  assert.deepEqual(newsletterMark({ body: "- newsletter:   Indented works too" }).summary, "Indented works too");
  assert.deepEqual(newsletterMark({ labels: [{ name: "no-newsletter" }], body: "Newsletter: yes please" }), { marked: false, optOut: true, summary: "" });
  assert.deepEqual(newsletterMark({ body: "Newsletter: skip" }), { marked: false, optOut: true, summary: "" });
  assert.deepEqual(newsletterMark({ labels: [{ name: "newsletter" }], body: "Newsletter: skip." }), { marked: false, optOut: true, summary: "" });
  assert.deepEqual(newsletterMark({ body: "Mentions the newsletter: in passing" }), { marked: false, optOut: false, summary: "" });
  assert.deepEqual(newsletterMark({}), { marked: false, optOut: false, summary: "" });
  // An opt-out on any marker line wins, wherever it stands.
  assert.deepEqual(newsletterMark({ body: "Newsletter: Faster boot.\nNewsletter: skip" }), { marked: false, optOut: true, summary: "" });
  assert.deepEqual(newsletterMark({ body: "Newsletter: First.\n- newsletter: Second." }).summary, "First.");
});

test("a marked pull request into main is announced with its summary; an unmarked one is not", () => {
  const pulls = [
    pull(400, "feature/arm", "main", "2026-10-12T10:00:00Z", { body: "Newsletter: Boots on ARM." }),
    pull(401, "feature/docs", "main", "2026-10-12T11:00:00Z", { labels: [{ name: "newsletter" }] }),
    pull(402, "feature/quiet", "main", "2026-10-12T12:00:00Z"),
    pull(403, "feature/dev-only", "develop", "2026-10-12T13:00:00Z", { labels: [{ name: "newsletter" }] }),
  ];
  const events = promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: since });
  assert.deepEqual(ids(events), [`marked:${repo}#400`, `marked:${repo}#401`]);
  assert.equal(events[0].kind, "marked");
  assert.equal(events[0].summary, "Boots on ARM.");
  assert.equal("summary" in events[1], false);
});

test("a promotion keeps its id, takes a summary, and can be opted out", () => {
  const pulls = [
    pull(371, "develop", "main", "2026-10-12T10:00:00Z", { body: "Newsletter: Networking lab." }),
    pull(372, "develop", "main", "2026-10-13T10:00:00Z", { labels: [{ name: "no-newsletter" }] }),
  ];
  const events = promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: since });
  assert.deepEqual(ids(events), [`promotion:${repo}#371`]);
  assert.equal(events[0].kind, "promotion");
  assert.equal(events[0].summary, "Networking lab.");
});

test("a marked-only project announces marked pull requests only, and no automatic A.0.0", () => {
  const pulls = [
    pull(371, "develop", "main", "2026-10-12T10:00:00Z"),
    pull(372, "develop", "main", "2026-10-13T10:00:00Z", { labels: [{ name: "newsletter" }] }),
  ];
  const events = promotionEvents({ projectId: "flinstone", repo, defaultBranch: "main", pulls, sinceIso: since, mode: "marked" });
  assert.deepEqual(ids(events), [`promotion:${repo}#372`]);
  const previous = { flinstone: { latestVersion: "5.2.2" }, qpu: { latestVersion: "1.9.0" } };
  const current = { flinstone: { latestVersion: "6.0.0" }, qpu: { latestVersion: "2.0.0" } };
  assert.deepEqual(ids(majorVersionEvents(previous, current, "2026-10-14", ["flinstone"])), ["major:qpu:2.0.0"]);
});

test("withVersions adds each project's synced version", () => {
  const events = [
    { id: "a", project: "flinstone", title: "x", href: "https://github.com/BPForbes/x", date: "2026-10-12" },
    { id: "b", project: "qpu", title: "y", href: "https://github.com/BPForbes/y", date: "2026-10-12", version: "9.9.9" },
    { id: "c", project: "emr", title: "z", href: "https://github.com/BPForbes/z", date: "2026-10-12" },
  ];
  const out = withVersions(
    events,
    { flinstone: { latestVersion: "5.2.2" }, qpu: { latestVersion: "1.0.0" }, emr: { latestVersion: "not a version!" } },
    { flinstone: { repo } },
  );
  assert.deepEqual(out.map((event) => event.version), ["5.2.2", "9.9.9", undefined]);
  assert.deepEqual(out.map((event) => event.source), [`https://github.com/${repo}`, undefined, undefined]);
});

test("acceptableEvents drops a source link the Worker would refuse, not the event", () => {
  const base = { id: "a", project: "x", title: "t", href: "https://github.com/BPForbes/x", date: "2026-10-12" };
  const out = acceptableEvents([{ ...base, source: "https://github.com/someone/else" }, { ...base, id: "b", source: "https://github.com/BPForbes/x" }]);
  assert.equal("source" in out[0], false);
  assert.equal(out[1].source, "https://github.com/BPForbes/x");
});

const pendingEvent = (id, date) => ({
  id,
  kind: "promotion",
  project: "qpu",
  title: `Release ${id}`,
  href: "https://github.com/BPForbes/BPForbes.QPU.github.io/pull/1",
  date,
});

test("withPending tries unsent events again and keeps this run's copy of a repeat", () => {
  const planned = [{ ...pendingEvent("promotion:a#2", "2026-12-07"), title: "New title" }];
  const pending = {
    events: [
      pendingEvent("promotion:a#1", "2026-12-01"),
      pendingEvent("promotion:a#2", "2026-12-06"),
    ],
  };
  const merged = withPending(planned, pending, "2026-12-07");
  assert.deepEqual(merged.map((event) => event.id), ["promotion:a#1", "promotion:a#2"]);
  assert.equal(merged[1].title, "New title");
});

test("withPending drops old, malformed and unacceptable pending events", () => {
  const pending = {
    events: [
      pendingEvent("promotion:old#1", "2026-11-06"),
      pendingEvent("promotion:edge#1", "2026-11-07"),
      { ...pendingEvent("promotion:bad#1", "2026-12-01"), href: "https://example.com/" },
      { id: "promotion:nodate#1", title: "x", href: "https://github.com/BPForbes/x" },
      "not an event",
      null,
    ],
  };
  const merged = withPending([], pending, "2026-12-07");
  assert.deepEqual(merged.map((event) => event.id), ["promotion:edge#1"]);
  assert.deepEqual(withPending([], undefined, "2026-12-07"), []);
  assert.deepEqual(withPending([], { events: "nope" }, "2026-12-07"), []);
});

test("batches keeps every request within the Worker's limit", async () => {
  const { readFileSync } = await import("node:fs");
  const worker = readFileSync(new URL("../newsletter-worker/index.mjs", import.meta.url), "utf8");
  assert.match(worker, new RegExp(`const MAX_EVENTS = ${WORKER_MAX_EVENTS};`));
  const events = Array.from({ length: 45 }, (_, index) => index);
  const split = batches(events, WORKER_MAX_EVENTS);
  assert.deepEqual(split.map((batch) => batch.length), [20, 20, 5]);
  assert.deepEqual(split.flat(), events);
  assert.deepEqual(batches([], 20), []);
  assert.throws(() => batches(events, 0), /positive integer/);
});

test("sign-up kinds: project releases and experience updates are separate choices", async () => {
  const { chosenKinds } = await import("../modules/newsletter-api.js");
  assert.deepEqual(chosenKinds(true, false), ["projects"]);
  assert.deepEqual(chosenKinds(false, true), ["experience"]);
  assert.deepEqual(chosenKinds(true, true), ["projects", "experience"]);
  assert.deepEqual(chosenKinds(false, false), []);
});

test("sign-up form: kinds fieldset defaults to projects only and stays visible in preferences mode", async () => {
  const { readFileSync } = await import("node:fs");
  const html = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");
  const fieldset = html.match(/<fieldset[^>]*data-newsletter-kinds[^>]*>[\s\S]*?<\/fieldset>/)?.[0] ?? "";
  assert.match(fieldset, /<legend>Send me:<\/legend>/);
  assert.match(fieldset, /name="kind-projects"[^>]*checked/);
  assert.doesNotMatch(fieldset, /name="kind-experience"[^>]*checked/);
  assert.match(fieldset, /name="kind-experience"[^>]*autocomplete="off"/);
  assert.doesNotMatch(fieldset, /data-newsletter-signup/);
});
