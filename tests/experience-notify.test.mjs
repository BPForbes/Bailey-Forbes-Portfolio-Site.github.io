import assert from "node:assert/strict";
import test from "node:test";

import {
  NOTE_MAX,
  capNote,
  experienceEndpoint,
  parseArgs,
  readCommitMarkers,
  run,
} from "../scripts/experience-notify.mjs";
import { markerFromText } from "../scripts/lib/newsletter.mjs";

const BEFORE = "a".repeat(40);
const AFTER = "b".repeat(40);
const TOKEN = "test-token-value";
const SEND_URL = "https://news.example.com/api/newsletter/send";

/** A stub of scripts/lib/experience-diff.mjs: pages are JSON { roles: { id: text } }. */
const stubExperience = {
  toWorkerEvents: (events) => events,
  parseExperience: (html) => JSON.parse(html),
  diffExperience(before, after) {
    const events = [];
    for (const [id, text] of Object.entries(after.roles)) {
      if (!(id in before.roles)) events.push({ id: `exp:${id}:new`, kind: "role-added", role: id });
      else if (before.roles[id] !== text) events.push({ id: `exp:${id}:chg`, kind: "role-changed", role: id });
    }
    const removed = Object.keys(before.roles).filter((id) => !(id in after.roles)).map((id) => ({ id }));
    return { events, removed };
  },
};

/** Build deps; `over` overrides parts. Returns deps plus the recorded calls. */
function setup(over = {}) {
  const logs = [];
  const posts = [];
  const pages = over.pages ?? {
    [BEFORE]: JSON.stringify({ roles: { a: "one" } }),
    [AFTER]: JSON.stringify({ roles: { a: "two" } }),
  };
  const deps = {
    args: { before: BEFORE, after: AFTER, dryRun: false, ...over.args },
    env: {
      EXPERIENCE_SWITCH: "on",
      NEWSLETTER_SEND_URL: SEND_URL,
      NEWSLETTER_SEND_TOKEN: TOKEN,
      REPOSITORY: "o/r",
      ...over.env,
    },
    git: {
      pageAt: (sha) => pages[sha] ?? null,
      resumeChanged: () => over.pdf ?? false,
      messages: () => over.messages ?? ["Update a role"],
    },
    labels: over.labels ?? (async () => []),
    fetch: async (url, init) => {
      posts.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ message: "sent" }) };
    },
    experience: stubExperience,
    log: (line) => logs.push(line),
  };
  return { deps, logs, posts };
}

test("parseArgs reads the flags and refuses unknown ones", () => {
  assert.deepEqual(parseArgs(["--before", "x", "--after", "y", "--dry-run"]), { before: "x", after: "y", dryRun: true });
  assert.throws(() => parseArgs(["--nope"]));
});

test("all events of one change set go out as one request", async () => {
  const { deps, posts } = setup({
    pages: {
      [BEFORE]: JSON.stringify({ roles: { a: "one" } }),
      [AFTER]: JSON.stringify({ roles: { a: "two", b: "new", c: "new" } }),
    },
  });
  const result = await run(deps);
  assert.equal(result.sent, true);
  assert.equal(posts.length, 1);
  assert.equal(posts[0].url, "https://news.example.com/api/newsletter/experience");
  assert.equal(posts[0].init.method, "POST");
  assert.equal(posts[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  const body = JSON.parse(posts[0].init.body);
  assert.equal(body.events.length, 3);
  assert.equal("note" in body, false);
  assert.equal("resume" in body, false);
});

test("the token is never printed", async () => {
  const { deps, logs } = setup();
  await run(deps);
  const dry = setup({ args: { dryRun: true } });
  await run(dry.deps);
  assert.equal([...logs, ...dry.logs].join("\n").includes(TOKEN), false);
});

test("dry run and a switch that is not on never call fetch", async () => {
  const cases = [
    { args: { dryRun: true } },
    { env: { EXPERIENCE_SWITCH: "" } },
    { env: { EXPERIENCE_SWITCH: "ON" } },
    { env: { DRY_RUN: "true" } },
  ];
  for (const over of cases) {
    const { deps, logs, posts } = setup(over);
    const result = await run(deps);
    assert.equal(result.sent, false);
    assert.equal(posts.length, 0);
    assert.ok(result.request.events.length > 0);
    assert.ok(logs.some((line) => line.includes("nothing sent")));
  }
});

test("a missing URL or token sends nothing", async () => {
  for (const env of [{ NEWSLETTER_SEND_URL: "" }, { NEWSLETTER_SEND_TOKEN: "" }]) {
    const { deps, posts } = setup({ env });
    assert.equal((await run(deps)).sent, false);
    assert.equal(posts.length, 0);
  }
});

test("no baseline sends nothing", async () => {
  for (const before of ["", "0".repeat(40), "not-a-sha", "c".repeat(40)]) {
    const { deps, posts, logs } = setup({ args: { before } });
    assert.equal((await run(deps)).sent, false);
    assert.equal(posts.length, 0);
    assert.ok(logs.some((line) => line.startsWith("No baseline")));
  }
});

test("a page from before the roles had ids is no baseline", async () => {
  const pages = { [BEFORE]: '<article class="entry"></article>', [AFTER]: JSON.stringify({ roles: { a: "one" } }) };
  const { deps, posts, logs } = setup({ pages });
  assert.equal((await run(deps)).sent, false);
  assert.equal(posts.length, 0);
  assert.ok(logs.some((line) => line.startsWith("No baseline") && line.includes("role ids")));
});

test("a PDF-only change sends nothing; with an event it adds the resume flag", async () => {
  const same = JSON.stringify({ roles: { a: "one" } });
  const pdfOnly = setup({ pdf: true, pages: { [BEFORE]: same, [AFTER]: same } });
  assert.equal((await run(pdfOnly.deps)).sent, false);
  assert.equal(pdfOnly.posts.length, 0);

  const both = setup({ pdf: true });
  await run(both.deps);
  assert.equal(JSON.parse(both.posts[0].init.body).resume, true);
});

test("a removed role is logged and not sent", async () => {
  const { deps, logs, posts } = setup({
    pages: {
      [BEFORE]: JSON.stringify({ roles: { a: "one", gone: "x" } }),
      [AFTER]: JSON.stringify({ roles: { a: "two" } }),
    },
  });
  await run(deps);
  assert.ok(logs.some((line) => line.includes("Removed role gone")));
  assert.equal(posts[0].init.body.includes("gone"), false);

  const removalOnly = setup({
    pages: {
      [BEFORE]: JSON.stringify({ roles: { a: "one", gone: "x" } }),
      [AFTER]: JSON.stringify({ roles: { a: "one" } }),
    },
  });
  assert.equal((await run(removalOnly.deps)).sent, false);
  assert.equal(removalOnly.posts.length, 0);
});

test("Newsletter: skip in a commit message opts out", async () => {
  const { deps, posts } = setup({ messages: ["Fix a typo", "Tidy\n\nNewsletter: skip"] });
  assert.equal((await run(deps)).sent, false);
  assert.equal(posts.length, 0);
});

test("the no-newsletter label opts out", async () => {
  const { deps, posts } = setup({ labels: async () => ["no-newsletter"] });
  assert.equal((await run(deps)).sent, false);
  assert.equal(posts.length, 0);
});

test("an unreachable label lookup stops a live run: the opt-out cannot be checked", async () => {
  const { deps, posts } = setup({
    labels: async () => {
      throw new Error("offline");
    },
  });
  await assert.rejects(run(deps), /Cannot confirm the no-newsletter label/);
  assert.equal(posts.length, 0);
});

test("a dry run or a switched-off run never looks up labels", async () => {
  for (const over of [{ args: { dryRun: true } }, { env: { EXPERIENCE_SWITCH: "off" } }]) {
    let looked = false;
    const { deps, posts } = setup({
      ...over,
      labels: async () => {
        looked = true;
        return [];
      },
    });
    assert.equal((await run(deps)).sent, false);
    assert.equal(looked, false);
    assert.equal(posts.length, 0);
  }
});

test("a Newsletter: sentence becomes the note, capped at 300 characters", async () => {
  const long = Array.from({ length: 80 }, (_, index) => `word${index}`).join(" ");
  const { deps, posts } = setup({ messages: [`Add role\n\nNewsletter: ${long}`] });
  await run(deps);
  const { note } = JSON.parse(posts[0].init.body);
  assert.ok(note.length <= NOTE_MAX);
  assert.ok(note.endsWith("…"));
  assert.match(note.slice(0, -1), /word\d+$/, "cut at a word boundary");

  const short = setup({ messages: ["Add role\n\nNewsletter: Now at the lab."] });
  await run(short.deps);
  assert.equal(JSON.parse(short.posts[0].init.body).note, "Now at the lab.");
});

test("capNote and readCommitMarkers", () => {
  assert.equal(capNote("a  b\nc"), "a b c");
  assert.ok(capNote("x".repeat(500)).length <= NOTE_MAX);
  assert.deepEqual(readCommitMarkers(["no marker"]), { skip: false, note: "" });
  assert.equal(readCommitMarkers(["Newsletter: Hello", "Newsletter: Off"]).skip, true);
  assert.equal(readCommitMarkers(["Newsletter: Hello", "Newsletter: Later"]).note, "Hello");
});

test("markerFromText reads the first marker line", () => {
  assert.deepEqual(markerFromText("x\nNewsletter: Skip."), { value: "Skip.", optOut: true });
  assert.deepEqual(markerFromText("nothing"), { value: "", optOut: false });
  assert.deepEqual(markerFromText(undefined), { value: "", optOut: false });
});

test("the endpoint comes from the send URL; http and other paths are refused", () => {
  assert.equal(experienceEndpoint(SEND_URL), "https://news.example.com/api/newsletter/experience");
  assert.equal(experienceEndpoint("https://x.dev/send?a=1"), "https://x.dev/experience");
  assert.throws(() => experienceEndpoint("http://news.example.com/api/newsletter/send"), /https/);
  assert.throws(() => experienceEndpoint("https://news.example.com/api/newsletter"), /\/send/);
  assert.throws(() => experienceEndpoint("not a url"), /valid/);
});

test("a Worker error fails the run without leaking the token", async () => {
  const { deps } = setup();
  deps.fetch = async () => ({ ok: false, status: 500, json: async () => ({ message: "boom" }) });
  await assert.rejects(run(deps), (error) => error.message.includes("500") && !error.message.includes(TOKEN));
});
