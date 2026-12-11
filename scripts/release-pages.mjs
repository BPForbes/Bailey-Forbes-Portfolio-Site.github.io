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
 * Pictures are best effort: without Playwright, a browser, or with a scene that
 * fails, the article is written without them and the run says why. Everything
 * written here is generated; the sync commits it with the metadata.
 */

import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { RELEASE_SCENES } from "./release-scenes.mjs";
import { captureScene } from "./lib/release-capture.mjs";
import { articleHtml, normalizeRecord, planReleases, previousPictured, withArticles } from "./lib/release-articles.mjs";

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

/** Playwright's Chromium, or undefined with the reason. */
async function openBrowser() {
  try {
    const { chromium } = await import("playwright");
    return { browser: await chromium.launch() };
  } catch (error) {
    return { reason: error instanceof Error ? error.message.split("\n")[0] : "no browser" };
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
  const scratch = mkdtempSync(join(tmpdir(), "release-frames-"));
  try {
    for (const { release, existing } of planned) {
      const dir = resolve(ROOT, `.${release.path}`);
      mkdirSync(dir, { recursive: true });
      const scene = RELEASE_SCENES[release.project];
      if (!existing && scene && args.capture) {
        opened ??= await openBrowser();
        if (!opened.browser) {
          process.stdout.write(`! ${release.project}: no pictures (${opened.reason})\n`);
        } else {
          const capture = await captureScene({ browser: opened.browser, scene, dir, scratch });
          if (capture.ok) {
            release.pictures = { alt: scene.alt, source: scene.url, still: capture.still, ...(capture.gif ? { gif: capture.gif } : {}) };
            process.stdout.write(`- ${release.project}: pictures saved${capture.gif ? " (with GIF)" : ""}\n`);
          } else {
            process.stdout.write(`! ${release.project}: no pictures (${capture.reason})\n`);
          }
        }
      }
      if (!existing) record.releases.push(release);
      writeFileSync(join(dir, "index.html"), articleHtml(release, previousPictured(record, release)));
      process.stdout.write(`- ${release.project}: article ${release.path}${existing ? " (already written)" : ""}\n`);
    }
  } finally {
    await opened?.browser?.close().catch(() => {});
    rmSync(scratch, { recursive: true, force: true });
  }

  writeFileSync(RECORD_PATH, `${JSON.stringify(record, null, 2)}\n`);
  writeFileSync(args.events, `${JSON.stringify({ ...plan, events: withArticles(events, planned.map((item) => item.release)) }, null, 2)}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
