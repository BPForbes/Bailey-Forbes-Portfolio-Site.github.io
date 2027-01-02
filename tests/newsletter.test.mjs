import assert from "node:assert/strict";
import { test } from "node:test";

import {
  WORKER_MAX_EVENTS,
  acceptableEvents,
  batches,
  withPending,
  withVersions,
} from "../scripts/lib/newsletter.mjs";

const repo = "BPForbes/Bailey-Forbes-Flinstone";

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

test("a newsletter file goes in a request of its own", () => {
  const file = { id: "f", file: {} };
  assert.deepEqual(batches([{ id: "a" }, file, { id: "b" }], 20), [[file], [{ id: "a" }, { id: "b" }]]);
});

test("a project's new newsletter file replaces its unsent one, and only its own", () => {
  const event = (id, project) => ({ id, project, kind: "marked", title: "T", href: "https://github.com/BPForbes/X", date: "2027-01-02", file: {} });
  const pending = { events: [event("file:old", "qpu"), event("file:other", "keyquorum")] };
  assert.deepEqual(withPending([event("file:new", "qpu")], pending, "2027-01-03").map(({ id }) => id), ["file:other", "file:new"]);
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
