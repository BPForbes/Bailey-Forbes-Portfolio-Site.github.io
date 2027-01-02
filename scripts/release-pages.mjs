#!/usr/bin/env node
/**
 * Write a release article for each project in a newsletter plan, with pictures
 * of the live project taken after the release.
 *
 *   node scripts/release-pages.mjs --events <plan.json> [--no-capture]
 *
 * <plan.json> is what `scripts/newsletter-notify.mjs --plan` wrote: the events
 * this sync will announce. For each project in it this script
 *
 *   1. picks the release's folder, projects/<id>/releases/<version>/ (or the
 *      date when there is no version), or reuses the folder an earlier run of
 *      the same events wrote;
 *   2. for a new release whose project has a scene (scripts/release-scenes.mjs),
 *      opens a headless browser, runs the scene and saves after.png, plus
 *      after.gif when the scene takes frames and ffmpeg is installed;
 *   3. writes the article, index.html, and records the release in
 *      data/releases.json;
 *   4. rewrites <plan.json> with each event's `article` and `image`, which the
 *      newsletter Worker puts in the email.
 *
 * A project's newsletter file is the article: this script draws its formulas and diagrams,
 * shows it on the page, and puts the finished email in the plan (scripts/lib/newsletter-*.mjs).
 * One that cannot be drawn gets no page and is not sent; the next sync tries it again.
 *
 * A scene's pictures are best effort: without Playwright, a browser, or with a scene that
 * fails, the article is written without them and the run says why. Everything
 * written here is generated; the sync commits it with the metadata.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { RELEASE_SCENES } from "./release-scenes.mjs";
import { captureScene } from "./lib/release-capture.mjs";
import { emailFile } from "./lib/newsletter-file.mjs";
import { drawPictures, openBrowser } from "./lib/newsletter-pictures.mjs";
import { drawings, pageHtml } from "./lib/newsletter-render.mjs";
import { SITE_ORIGIN, articleHtml, normalizeRecord, planReleases, previousPictured, withArticles } from "./lib/release-articles.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const RECORD_PATH = resolve(ROOT, "data/releases.json");

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = { events: "", capture: true };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--events") args.events = String(argv[++index] ?? "");
    else if (arg === "--no-capture") args.capture = false;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.events) throw new Error("--events <file> is required");
  return args;
}

/** @param {string} path */
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

/**
 * A project's newsletter drawn for its page and its email: every formula and diagram saved
 * in `dir`, the page's HTML, and the event with the finished email in place of the
 * document. A newsletter that cannot be drawn is reported and gets neither; its event
 * keeps the document, so the next sync tries it again.
 *
 * @param {any} event
 * @param {{ dir: string, page: string, openBrowser: () => Promise<{ browser?: any, reason?: string }> }} options
 */
async function drawNewsletter(event, { dir, page, openBrowser }) {
  const { doc } = event.file;
  try {
    /** @type {import("./lib/newsletter-render.mjs").Pictures} */
    let pictures = {};
    if (drawings(doc).size) {
      const { browser, reason } = await openBrowser();
      if (!browser) throw new Error(`no browser to draw its formulas and diagrams (${reason})`);
      pictures = await drawPictures(doc, { browser, dir });
    }
    const files = Object.values(pictures).flatMap((picture) => [picture.light.file, picture.dark.file]);
    event.file = { ...emailFile(doc, { pictures, page }), pictures: files.map((file) => `${page}${file}`) };
    return { ...pageHtml(doc, { pictures }), subject: doc.subject };
  } catch (error) {
    process.stdout.write(`::warning title=Newsletter not sent for ${event.project}::${error instanceof Error ? error.message.split("\n")[0] : String(error)}\n`);
    return undefined;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const plan = readJson(args.events);
  const events = Array.isArray(plan?.events) ? plan.events : [];
  if (events.length === 0) {
    process.stdout.write("No events; no release articles to write.\n");
    return;
  }

  // No record yet starts one. A record that exists but cannot be read stops here, so
  // the release history and its folder names are never replaced by an empty record.
  let stored;
  if (existsSync(RECORD_PATH)) {
    try {
      stored = JSON.parse(readFileSync(RECORD_PATH, "utf8"));
    } catch (error) {
      throw new Error(`${RECORD_PATH} cannot be read (${error instanceof Error ? error.message : String(error)}); no release articles written.`);
    }
  }
  const record = normalizeRecord(stored);
  const today = new Date().toISOString().slice(0, 10);
  const planned = planReleases(events, record, today);

  /** @type {Awaited<ReturnType<typeof openBrowser>> | undefined} */
  let opened;
  /** @type {Set<(typeof planned)[number]>} */
  const skipped = new Set();
  const scratch = mkdtempSync(join(tmpdir(), "release-frames-"));
  try {
    const openOnce = async () => (opened ??= await openBrowser());
    for (const item of planned) {
      const { release, existing } = item;
      const dir = resolve(ROOT, `.${release.path}`);
      mkdirSync(dir, { recursive: true });
      const own = events.find((event) => event.project === release.project && event.file?.doc);
      const newsletter = own ? await drawNewsletter(own, { dir, page: `${SITE_ORIGIN}${release.path}`, openBrowser: openOnce }) : undefined;
      if (own && !newsletter) {
        // No page for an email that is not going out. An earlier run's page stays as it is.
        if (!existing) rmSync(dir, { recursive: true, force: true });
        skipped.add(item);
        continue;
      }
      const scene = RELEASE_SCENES[release.project];
      if (!existing && scene && args.capture) {
        const { browser, reason } = await openOnce();
        if (!browser) {
          process.stdout.write(`! ${release.project}: no pictures (${reason})\n`);
        } else {
          const capture = await captureScene({ browser, scene, dir, scratch });
          if (capture.ok) {
            release.pictures = { alt: scene.alt, source: scene.url, still: capture.still, ...(capture.gif ? { gif: capture.gif } : {}) };
            process.stdout.write(`- ${release.project}: pictures saved${capture.gif ? " (with GIF)" : ""}\n`);
          } else {
            process.stdout.write(`! ${release.project}: no pictures (${capture.reason})\n`);
          }
        }
      }
      if (!existing) record.releases.push(release);
      writeFileSync(join(dir, "index.html"), articleHtml(release, previousPictured(record, release), newsletter));
      process.stdout.write(`- ${release.project}: article ${release.path}${existing ? " (already written)" : ""}\n`);
    }
  } finally {
    await opened?.browser?.close().catch(() => {});
    rmSync(scratch, { recursive: true, force: true });
  }

  writeFileSync(RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`);
  writeFileSync(args.events, `${JSON.stringify({ ...plan, events: withArticles(events, planned.filter((item) => !skipped.has(item)).map((item) => item.release)) }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
