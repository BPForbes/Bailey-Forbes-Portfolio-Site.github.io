#!/usr/bin/env node
/**
 * Email newsletter subscribers the newsletter files that changed since the last sync.
 *
 *   node scripts/newsletter-notify.mjs --dry-run
 *   node scripts/newsletter-notify.mjs --plan <plan.json> [--pending <pending.json>]
 *   node scripts/newsletter-notify.mjs --events <plan.json> [--dry-run]
 *
 * The sync uses the two-step form. `--plan` finds the events and writes them to
 * <plan.json> without sending; scripts/release-pages.mjs then writes a release
 * article (with pictures) for each project and adds its address to the events;
 * after the commit is pushed, `--events` waits until those articles are live on
 * bailey-forbes.com and sends. A newsletter file whose page or pictures are missing waits
 * for the next sync. For any other event, an article that is not live within
 * NEWSLETTER_LIVE_TIMEOUT_SECONDS (900 by default) is still linked, but its
 * picture is left out of the email, so no email shows a broken image.
 *
 * With `--pending`, the plan also takes in the events an earlier run planned but
 * could not confirm as sent, and the file is rewritten to hold this plan (or
 * removed when the plan is empty). The sync commits it with the metadata and
 * removes it once `--events` has sent everything, which `--events` reports as
 * `sent=true` in GITHUB_OUTPUT. A send that fails is therefore tried again by the
 * next sync; the Worker skips anything an earlier broadcast announced. The Worker
 * takes at most WORKER_MAX_EVENTS events a request, so a larger plan goes in
 * several requests.
 *
 * Reads each project's newsletter file (newsletter.html, .md or .txt at the root of its
 * default branch, scripts/lib/newsletter-file.mjs) and announces the ones that changed
 * since the version recorded in data/newsletter-files.json. `--plan` records the new
 * versions there, and the sync commits it with the plan. A file that cannot be emailed is
 * reported as a warning with the reason, is not recorded, and stops nothing else. The
 * events go to the newsletter Worker, which sends each file as one Resend broadcast to
 * its project's topic and skips events an earlier broadcast already announced.
 *
 * Configuration comes from the environment and is never logged:
 *   NEWSLETTER_SEND_URL    the Worker's /api/newsletter/send address
 *   NEWSLETTER_SEND_TOKEN  the shared bearer token the Worker checks
 *   GITHUB_TOKEN / PORTFOLIO_GITHUB_TOKEN  optional, for the pull-request reads
 *
 * With either NEWSLETTER_ variable unset the script lists what it found and
 * sends nothing, so this step is harmless until the Worker is set up.
 * --dry-run does the same on purpose.
 */

import { appendFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PROJECT_SOURCES } from "./project-sources.mjs";
import { GitHubClient } from "./lib/github.mjs";
import { githubReader } from "./lib/newsletter-code.mjs";
import { newsletterFileEvent, pickNewsletterFile } from "./lib/newsletter-file.mjs";
import {
  WORKER_MAX_EVENTS,
  acceptableEvents,
  batches,
  isReady,
  waitForArticles,
  withPending,
  withVersions,
} from "./lib/newsletter.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const CURRENT_PATH = resolve(ROOT, "data/project-metadata.json");
/** The version of each project's newsletter file that was last announced. */
const FILES_PATH = resolve(ROOT, "data/newsletter-files.json");

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = { plan: "", pending: "", events: "", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--plan") args.plan = String(argv[++index] ?? "");
    else if (arg === "--pending") args.pending = String(argv[++index] ?? "");
    else if (arg === "--events") args.events = String(argv[++index] ?? "");
    else if (arg === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  // Sending without a plan would leave the versions unrecorded, so that form only lists.
  if (args.events ? args.plan || args.pending : args.plan ? args.dryRun : args.pending || !args.dryRun) {
    throw new Error("use --plan <file> [--pending <file>], --events <file> [--dry-run], or --dry-run");
  }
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
 * The events this sync announces, and the file versions to record once they are planned.
 *
 * @param {any} current  data/project-metadata.json
 */
async function findEvents(current) {
  const today = new Date().toISOString().slice(0, 10);
  const seen = readJson(FILES_PATH) ?? {};
  const versions = { ...seen };
  const events = [];
  const client = new GitHubClient({ token: process.env.PORTFOLIO_GITHUB_TOKEN || process.env.GITHUB_TOKEN });
  for (const [projectId, { repo }] of Object.entries(PROJECT_SOURCES)) {
    const warn = (/** @type {string} */ problem) => process.stdout.write(`::warning title=Newsletter not sent for ${projectId}::${repo}: ${problem}\n`);
    try {
      const picked = pickNewsletterFile(await client.listDirectory(repo, ""));
      if (picked.problem) warn(picked.problem);
      if (!picked.name) continue;
      // The file and the code it names are read at one commit, which its links point to.
      const reader = await githubReader(client, repo, current.projects?.[projectId]?.defaultBranch ?? "main");
      const source = await client.readFile(repo, picked.name, reader.commit);
      if (source === undefined) throw new Error(`${picked.name} is listed but could not be read`);
      const { event, hash, problem } = await newsletterFileEvent({ projectId, repo, name: picked.name, source, seen: seen[projectId], today, reader });
      if (problem) { warn(`${picked.name}: ${problem}`); continue; }
      versions[projectId] = hash;
      if (event) events.push(event);
    } catch (error) {
      // Stop before the metadata commit, so the next sync reads every file again.
      throw new Error(`Could not read the newsletter file for ${projectId}; nothing committed, the next sync tries again. (${error instanceof Error ? error.message : String(error)})`);
    }
  }
  return { events: acceptableEvents(withVersions(events, current.projects, PROJECT_SOURCES)), versions };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  /** @type {any[]} */
  let accepted;
  if (args.events) {
    const plan = readJson(args.events);
    accepted = Array.isArray(plan?.events) ? plan.events : [];
  } else {
    const current = readJson(CURRENT_PATH);
    if (!current) throw new Error("data/project-metadata.json could not be read");
    const found = await findEvents(current);
    accepted = found.events;
    if (args.pending) {
      const before = accepted.length;
      accepted = withPending(accepted, readJson(args.pending), new Date().toISOString().slice(0, 10));
      if (accepted.length > before) process.stdout.write(`Trying ${accepted.length - before} unsent event(s) again.\n`);
      if (accepted.length > 0) writeFileSync(args.pending, `${JSON.stringify({ events: accepted }, null, 2)}\n`);
      else rmSync(args.pending, { force: true });
    }
    if (args.plan) {
      writeFileSync(FILES_PATH, `${JSON.stringify(found.versions, null, 2)}\n`);
      writeFileSync(args.plan, `${JSON.stringify({ events: accepted }, null, 2)}\n`);
      for (const event of accepted) process.stdout.write(`- ${event.id}: ${event.title}\n`);
      process.stdout.write(`Planned ${accepted.length} event(s); nothing sent yet.\n`);
      // The workflow installs a browser for the release pictures only when there is something to photograph.
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `events=${accepted.length}\n`);
      return;
    }
  }
  if (accepted.length === 0) {
    process.stdout.write("No newsletter file changed since the last sync.\n");
    return;
  }
  for (const event of accepted) process.stdout.write(`- ${event.id}: ${event.title}\n`);

  const url = process.env.NEWSLETTER_SEND_URL ?? "";
  const token = process.env.NEWSLETTER_SEND_TOKEN ?? "";
  if (args.dryRun || !url || !token) {
    process.stdout.write(args.dryRun ? "Dry run; nothing sent.\n" : "Newsletter is not configured; nothing sent.\n");
    return;
  }
  if (!url.startsWith("https://")) throw new Error("NEWSLETTER_SEND_URL must be https");

  const timeoutSeconds = Number(process.env.NEWSLETTER_LIVE_TIMEOUT_SECONDS ?? "900");
  accepted = await waitForArticles(accepted, {
    timeoutMs: (Number.isFinite(timeoutSeconds) && timeoutSeconds >= 0 ? timeoutSeconds : 900) * 1000,
    log: (line) => process.stdout.write(`${line}\n`),
  });
  // A newsletter whose formulas, diagrams or page are not there yet waits for the next sync
  // (data/newsletter-pending.json keeps it); the rest go out.
  const waiting = accepted.filter((event) => !isReady(event));
  for (const event of waiting) process.stdout.write(`::warning title=Newsletter waiting::${event.id}: its page or pictures are not ready; the next sync tries again.\n`);
  accepted = accepted.filter(isReady);

  for (const batch of batches(accepted, WORKER_MAX_EVENTS)) {
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ events: batch }),
      signal: AbortSignal.timeout(60000),
    });
    const result = /** @type {{ message?: string, sent?: string[], skipped?: string[] }} */ (
      await response.json().catch(() => ({}))
    );
    if (!response.ok) {
      throw new Error(`Newsletter Worker answered ${response.status}: ${result.message ?? "no message"}`);
    }
    process.stdout.write(
      `Newsletter: ${result.message ?? "sent"} (${(result.sent ?? []).length} new event(s)).\n`,
    );
    for (const id of result.skipped ?? []) {
      process.stdout.write(`Newsletter: skipped ${id}; its project has no topic, so it is not sent or retried.\n`);
    }
  }
  if (waiting.length) return;
  // Every event is sent, was already announced, or was skipped (listed above) because its
  // project has no topic, so nothing is left to try again.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "sent=true\n");
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
