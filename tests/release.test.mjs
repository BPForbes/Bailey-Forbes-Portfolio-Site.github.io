import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { waitForArticles } from "../scripts/lib/newsletter.mjs";
import { articleHtml, displayDate, newestVersion, planReleases, previousPictured, releaseTitle, slugFor, withArticles } from "../scripts/lib/release-articles.mjs";
import { MAX_GIF_BYTES, captureScene, framesToGif, gifSize, pngSize, validScene } from "../scripts/lib/release-capture.mjs";
import { RELEASE_SCENES } from "../scripts/release-scenes.mjs";

const flinstone = (number, extra = {}) => ({
  id: `promotion:BPForbes/Bailey-Forbes-Flinstone#${number}`,
  kind: "promotion",
  project: "flinstone",
  title: `Promote develop to main #${number}`,
  href: `https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/${number}`,
  source: "https://github.com/BPForbes/Bailey-Forbes-Flinstone",
  ...extra,
});
const picture = (file, width = 1200, height = 800) => ({ file, width, height, bytes: 10 });

/** A PNG header of the given size: enough for pngSize. */
function png(width, height) {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}
const gif = (width, height) => new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, width & 255, width >> 8, height & 255, height >> 8, 0, 0]);

test("picture headers are read, and anything else is refused", () => {
  assert.deepEqual(pngSize(png(1200, 800)), { width: 1200, height: 800 });
  assert.deepEqual(gifSize(gif(600, 400)), { width: 600, height: 400 });
  assert.equal(pngSize(gif(600, 400)), undefined);
  assert.equal(gifSize(png(1, 1)), undefined);
  assert.equal(pngSize(new Uint8Array(4)), undefined);
});

test("every scene is valid and opens only the projects' public builds", () => {
  for (const [project, scene] of Object.entries(RELEASE_SCENES)) assert.ok(validScene(scene), project);
  assert.ok(!("homework-central" in RELEASE_SCENES) && !("emr" in RELEASE_SCENES), "projects without a public build have no scene");
  const scene = RELEASE_SCENES.keyquorum;
  assert.ok(!validScene({ ...scene, url: "https://evil.example/" }));
  assert.ok(!validScene({ ...scene, alt: "" }));
  assert.ok(!validScene({ ...scene, steps: [{ action: "eval", value: "1" }] }));
  assert.ok(!validScene({ ...scene, steps: [{ action: "frames", count: 500, intervalMs: 100 }] }));
  assert.ok(!validScene({ ...scene, steps: [{ action: "pause", ms: 600000 }] }));
});

test("slugs follow the version, then the date, and never repeat", () => {
  const record = { releases: [{ project: "qpu", slug: "2.1.0" }, { project: "qpu", slug: "2.1.0-2" }, { project: "flinstone", slug: "2026-12-04" }] };
  assert.equal(slugFor(record, "qpu", "2.1.0", "2026-12-04"), "2.1.0-3");
  assert.equal(slugFor(record, "flinstone", "5.3.0", "2026-12-04"), "5.3.0");
  assert.equal(slugFor(record, "flinstone", undefined, "2026-12-04"), "2026-12-04-2");
  assert.equal(slugFor(record, "flinstone", "not/a slug", "2026-12-05"), "2026-12-05");
  assert.equal(displayDate("2026-12-05"), "5 Dec 2026");
});

test("one release per project, and a rerun gets the same release back", () => {
  const events = [flinstone(450, { version: "5.3.0", summary: "Faster boot." }), flinstone(451), { ...flinstone(9), id: "marked:BPForbes/KeyQuorum#9", project: "keyquorum", kind: "marked" }];
  const record = { releases: [] };
  const planned = planReleases(events, record, "2026-12-04");
  assert.deepEqual(planned.map((item) => [item.release.project, item.release.slug, item.existing]), [["flinstone", "5.3.0", false], ["keyquorum", "2026-12-04", false]]);
  assert.equal(planned[0].release.path, "/projects/flinstone/releases/5.3.0/");
  assert.deepEqual(planned[0].release.events.map((event) => event.id), [events[0].id, events[1].id]);
  assert.equal(planned[0].release.events[0].summary, "Faster boot.");
  assert.equal(record.releases.length, 0, "planning writes nothing to the record");

  record.releases.push(...planned.map((item) => item.release));
  const again = planReleases(events, record, "2026-12-05");
  assert.ok(again.every((item) => item.existing));
  assert.equal(again[0].release, planned[0].release);
});

test("an article that combines a retried event with a newer one is titled with the newer version", () => {
  // withPending puts the retried 5.3.0 event first.
  const events = [flinstone(450, { version: "5.3.0" }), flinstone(470, { version: "6.0.0" })];
  const [planned] = planReleases(events, { releases: [] }, "2026-12-07");
  assert.equal(planned.release.version, "6.0.0");
  assert.equal(planned.release.slug, "6.0.0");
  assert.deepEqual(planned.release.events.map((event) => event.id), events.map((event) => event.id));
  assert.equal(newestVersion([flinstone(1, { version: "5.0.0-rc.1" }), flinstone(2, { version: "5.0.0" })]), "5.0.0");
  assert.equal(newestVersion([flinstone(1, { version: "build 13" })]), "build 13");
  assert.equal(newestVersion([flinstone(1)]), undefined);
});

test("the before picture is the project's last pictured release", () => {
  const first = { project: "qpu", slug: "2.0.0", date: "2026-12-01", path: "/projects/qpu/releases/2.0.0/", events: [], pictures: { alt: "a", source: "s", still: picture("after.png") } };
  const unpictured = { project: "qpu", slug: "2.0.1", date: "2026-12-02", path: "/projects/qpu/releases/2.0.1/", events: [] };
  const other = { ...first, project: "keyquorum", slug: "1.0.0" };
  const current = { project: "qpu", slug: "2.1.0", date: "2026-12-02", path: "/projects/qpu/releases/2.1.0/", events: [] };
  const record = { releases: [first, unpictured, other, current] };
  assert.equal(previousPictured(record, current), first);
  assert.equal(previousPictured(record, first), undefined);
});

test("the article escapes what it quotes, says where pictures came from, and embeds the lab", () => {
  const before = { project: "flinstone", slug: "5.2.2", version: "5.2.2", date: "2026-11-20", path: "/projects/flinstone/releases/5.2.2/", events: [], pictures: { alt: "Old terminal.", source: "https://bpforbes.github.io/Bailey-Forbes-Flinstone/", still: picture("after.png") } };
  const release = {
    project: "flinstone", slug: "5.3.0", version: "5.3.0", date: "2026-12-04", path: "/projects/flinstone/releases/5.3.0/",
    events: [{ ...flinstone(450), title: "Shell <b>version</b> & more", summary: "Prints \"5.3.0\"." }],
    pictures: { alt: "New terminal.", source: "https://bpforbes.github.io/Bailey-Forbes-Flinstone/", still: picture("after.png"), gif: picture("after.gif", 600, 400) },
  };
  const html = articleHtml(release, before);
  assert.equal(releaseTitle(release), "Flinstone Kernel 5.3.0");
  assert.match(html, /<h1>Flinstone Kernel 5\.3\.0<\/h1>/);
  assert.match(html, /Shell &lt;b&gt;version&lt;\/b&gt; &amp; more/);
  assert.match(html, /Prints &quot;5\.3\.0&quot;\./);
  assert.ok(!html.includes("<b>version</b>"));
  assert.match(html, /<h2 id="release-pictures-title">Before and after<\/h2>/);
  assert.match(html, /src="\/projects\/flinstone\/releases\/5\.3\.0\/after\.gif" alt="New terminal\." width="600" height="400"/);
  // Only the GIF is hidden under reduced motion; the still after it stays.
  assert.match(html, /<figure class="shot shot-motion">\s*<img src="\/projects\/flinstone\/releases\/5\.3\.0\/after\.gif"/);
  assert.match(html, /<figure class="shot">\s*<img src="\/projects\/flinstone\/releases\/5\.3\.0\/after\.png"/);
  assert.match(html, /src="\/projects\/flinstone\/releases\/5\.2\.2\/after\.png" alt="Old terminal\."/);
  assert.match(html, /captured 4 Dec 2026 from <a href="https:\/\/bpforbes\.github\.io\/Bailey-Forbes-Flinstone\/">/);
  assert.match(html, /Before: captured 20 Nov 2026 .* for <a href="\/projects\/flinstone\/releases\/5\.2\.2\/">Flinstone Kernel 5\.2\.2<\/a>/);
  assert.match(html, /<div data-guest-window data-guest="flinstone" data-guest-solo><\/div>/);
  assert.match(html, /href="\/projects\/flinstone\/">Flinstone Kernel project page/);
  assert.match(html, /href="https:\/\/github\.com\/BPForbes\/Bailey-Forbes-Flinstone">Source on GitHub/);
  assert.match(html, /Do not edit by hand/);

  const plain = articleHtml({ project: "homework-central", slug: "2026-12-04", date: "2026-12-04", path: "/projects/homework-central/releases/2026-12-04/", events: [{ id: "x", title: "Rooms", href: "https://github.com/BPForbes/Homework-Central/pull/1" }] });
  assert.ok(!plain.includes("<img") && !plain.includes("data-guest-window"), "no pictures and no lab where there are none");
  assert.match(plain, /<h1>Homework Central update<\/h1>/);
});

test("events gain their article and the email's picture: the GIF with a still, else the PNG", () => {
  const events = [flinstone(450), { ...flinstone(9), id: "k", project: "keyquorum" }, { ...flinstone(3), id: "q", project: "qpu" }];
  const releases = [
    { project: "flinstone", path: "/projects/flinstone/releases/5.3.0/", pictures: { alt: "Terminal.", source: "s", still: picture("after.png"), gif: picture("after.gif", 600, 400) } },
    { project: "keyquorum", path: "/projects/keyquorum/releases/2026-12-04/", pictures: { alt: "Lab.", source: "s", still: picture("after.png", 1200, 800) } },
  ];
  const [withGif, withPng, untouched] = withArticles(events, releases);
  assert.equal(withGif.article, "https://bailey-forbes.com/projects/flinstone/releases/5.3.0/");
  assert.deepEqual(withGif.image, { src: "https://bailey-forbes.com/projects/flinstone/releases/5.3.0/after.gif", still: "https://bailey-forbes.com/projects/flinstone/releases/5.3.0/after.png", alt: "Terminal.", width: 600, height: 400 });
  assert.deepEqual(withPng.image, { src: "https://bailey-forbes.com/projects/keyquorum/releases/2026-12-04/after.png", alt: "Lab.", width: 1200, height: 800 });
  assert.deepEqual(untouched, events[2]);
});

/** A stand-in for Playwright's browser that records what the scene did. */
function fakeBrowser({ shot = png(1200, 800), failAt } = {}) {
  const calls = [];
  let closed = false;
  const page = {
    goto: async (url) => { calls.push(["goto", url]); },
    waitForSelector: async (selector) => {
      calls.push(["wait", selector]);
      if (failAt === selector) throw new Error(`Timeout waiting for ${selector}\nmore detail`);
      return { screenshot: async () => shot };
    },
    fill: async (selector, value) => { calls.push(["fill", selector, value]); },
    click: async (selector) => { calls.push(["click", selector]); },
    keyboard: { press: async (key) => { calls.push(["press", key]); } },
    waitForTimeout: async () => {},
    screenshot: async () => shot,
  };
  return {
    calls,
    closed: () => closed,
    newContext: async (options) => { calls.push(["context", options.viewport]); return { newPage: async () => page, close: async () => { closed = true; } }; },
  };
}

test("a scene's steps run in order and leave a PNG and a GIF, with no frames behind", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "release-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const browser = fakeBrowser();
  let ffmpeg;
  const run = async (file, args) => { ffmpeg = [file, args]; writeFileSync(args.at(-1), gif(600, 400)); return true; };
  const result = await captureScene({ browser, scene: RELEASE_SCENES.flinstone, dir, run });
  assert.equal(result.ok, true);
  assert.deepEqual(result.still, { file: "after.png", width: 1200, height: 800, bytes: 24 });
  assert.deepEqual(result.gif, { file: "after.gif", width: 600, height: 400, bytes: 12 });
  assert.deepEqual(browser.calls.slice(0, 6), [
    ["context", { width: 1200, height: 800 }],
    ["goto", "https://bpforbes.github.io/Bailey-Forbes-Flinstone/"],
    ["wait", "#guest-cmd:enabled"],
    ["fill", "#guest-cmd", "version"],
    ["click", "#guest-cmd-run"],
    ["wait", "#screen"],
  ]);
  assert.equal(ffmpeg[0], "ffmpeg");
  assert.equal(ffmpeg[1][ffmpeg[1].indexOf("-framerate") + 1], "1000/250");
  assert.deepEqual(readdirSync(dir).sort(), ["after.gif", "after.png"]);
  assert.ok(browser.closed());
});

test("a failed step, a bad picture or a missing ffmpeg never throws", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "release-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const failing = fakeBrowser({ failAt: "#guest-cmd:enabled" });
  assert.deepEqual(await captureScene({ browser: failing, scene: RELEASE_SCENES.flinstone, dir }), { ok: false, reason: "Timeout waiting for #guest-cmd:enabled" });
  assert.ok(failing.closed());
  assert.deepEqual(readdirSync(dir), []);

  assert.deepEqual(await captureScene({ browser: fakeBrowser({ shot: gif(1, 1) }), scene: RELEASE_SCENES.keyquorum, dir }), { ok: false, reason: "not a PNG" });
  assert.deepEqual(await captureScene({ browser: fakeBrowser(), scene: { ...RELEASE_SCENES.qpu, url: "https://evil.example/" }, dir }), { ok: false, reason: "invalid scene" });

  const noFfmpeg = await captureScene({ browser: fakeBrowser(), scene: RELEASE_SCENES.flinstone, dir, run: async () => false });
  assert.equal(noFfmpeg.ok, true);
  assert.equal(noFfmpeg.gif, undefined);

  const tooBig = await captureScene({
    browser: fakeBrowser(), scene: RELEASE_SCENES.flinstone, dir,
    run: async (_file, args) => { const big = new Uint8Array(MAX_GIF_BYTES + 1); big.set(gif(600, 400)); writeFileSync(args.at(-1), big); return true; },
  });
  assert.equal(tooBig.gif, undefined);
  assert.ok(!existsSync(join(dir, "after.gif")), "an oversized GIF is not kept");
});

test("a scene that hangs is stopped at its time limit", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "release-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const browser = fakeBrowser();
  const hanging = { newContext: async (options) => { const context = await browser.newContext(options); const page = await context.newPage(); page.goto = () => new Promise(() => {}); return { ...context, newPage: async () => page }; } };
  const result = await captureScene({ browser: hanging, scene: { ...RELEASE_SCENES.keyquorum, timeoutMs: 20 }, dir });
  assert.deepEqual(result, { ok: false, reason: "timed out" });
});

test("a browser context that opens after the time limit is closed and shoots nothing", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "release-test-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const browser = fakeBrowser();
  let release;
  const late = { newContext: (options) => new Promise((resolve) => { release = () => resolve(browser.newContext(options)); }) };
  const result = await captureScene({ browser: late, scene: { ...RELEASE_SCENES.flinstone, timeoutMs: 20 }, dir });
  assert.deepEqual(result, { ok: false, reason: "timed out" });
  release();
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(browser.closed(), "the late context is closed");
  assert.ok(!browser.calls.some(([step]) => step === "goto"), "no page is opened in it");
  assert.deepEqual(readdirSync(dir), []);
});

test("framesToGif asks ffmpeg for a looping, email-width GIF", async () => {
  let seen;
  await framesToGif("/x/frame-%02d.png", 500, "/x/after.gif", async (file, args) => { seen = [file, args]; return true; });
  assert.equal(seen[0], "ffmpeg");
  assert.deepEqual(seen[1].slice(seen[1].indexOf("-framerate"), seen[1].indexOf("-framerate") + 4), ["-framerate", "1000/500", "-i", "/x/frame-%02d.png"]);
  // Slower than one frame a second keeps its own interval rather than rounding to 1 fps.
  await framesToGif("/x/frame-%02d.png", 2000, "/x/after.gif", async (file, args) => { seen = [file, args]; return true; });
  assert.equal(seen[1][seen[1].indexOf("-framerate") + 1], "1000/2000");
  assert.match(seen[1][seen[1].indexOf("-vf") + 1], /^scale=600:-1/);
  assert.deepEqual(seen[1].slice(-3), ["-loop", "0", "/x/after.gif"]);
});

test("waitForArticles waits for each article and its picture, then drops pictures still missing", async () => {
  const live = new Set(["https://bailey-forbes.com/projects/qpu/releases/2.1.0/"]);
  let clock = 0;
  const lines = [];
  const events = [
    { id: "a", article: "https://bailey-forbes.com/projects/qpu/releases/2.1.0/", image: { src: "https://bailey-forbes.com/projects/qpu/releases/2.1.0/after.png" } },
    { id: "b", article: "https://bailey-forbes.com/projects/keyquorum/releases/2.0.0/", image: { src: "https://bailey-forbes.com/projects/keyquorum/releases/2.0.0/after.png" } },
    { id: "c" },
  ];
  const result = await waitForArticles(events, {
    timeoutMs: 60000,
    intervalMs: 20000,
    isLive: async (url) => live.has(url),
    // The QPU picture goes live on the second look; KeyQuorum never does.
    sleep: async (ms) => { clock += ms; live.add("https://bailey-forbes.com/projects/qpu/releases/2.1.0/after.png"); },
    now: () => clock,
    log: (line) => lines.push(line),
  });
  assert.deepEqual(result[0], events[0]);
  assert.deepEqual(result[1], { id: "b", article: events[1].article });
  assert.deepEqual(result[2], events[2]);
  assert.equal(clock, 60000);
  assert.deepEqual(lines, ["! https://bailey-forbes.com/projects/keyquorum/releases/2.0.0/ is not live yet; sending its link without the picture"]);

  const letter = { id: "file:x", article: events[1].article, file: { html: "x", pictures: [`${events[1].article}math-1-light.png`] } };
  const waiting = { timeoutMs: 0, sleep: async () => {}, now: () => 0, log: () => {} };
  const [held] = await waitForArticles([letter], { ...waiting, isLive: async (url) => url === letter.article });
  assert.equal(held.waiting, true, "a newsletter waits for its pictures");
  const [ready] = await waitForArticles([letter], { ...waiting, isLive: async () => true });
  assert.equal(ready.waiting, undefined);

  let looks = 0;
  await waitForArticles([{ id: "x" }], { isLive: async () => { looks += 1; return true; }, sleep: async () => assert.fail("nothing to wait for") });
  assert.equal(looks, 0);
});
