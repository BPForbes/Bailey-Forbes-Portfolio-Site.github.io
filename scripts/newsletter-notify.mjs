#!/usr/bin/env node
/**
 * Tell newsletter subscribers about project migrations found by this sync.
 *
 *   node scripts/newsletter-notify.mjs --previous <old project-metadata.json> [--dry-run]
 *   node scripts/newsletter-notify.mjs --previous <old> --plan <plan.json> [--pending <pending.json>]
 *   node scripts/newsletter-notify.mjs --events <plan.json> [--dry-run]
 *
 * The sync uses the two-step form. `--plan` finds the events and writes them to
 * <plan.json> without sending; scripts/release-pages.mjs then writes a release
 * article (with pictures) for each project and adds its address to the events;
 * after the commit is pushed, `--events` waits until those articles are live on
 * bailey-forbes.com and sends. An article that is not live within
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
 * Compares the snapshot from before the sync with data/project-metadata.json and
 * asks GitHub for promotion pull requests (develop -> main), and for pull requests
 * marked as newsletter-worthy (scripts/lib/newsletter.mjs), merged since the old
 * snapshot was written. The events go to the newsletter Worker, which sends one
 * Resend broadcast per run to the subscriber segment and skips events an earlier
 * broadcast already announced.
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
import {
  WORKER_MAX_EVENTS,
  acceptableEvents,
  batches,
  majorVersionEvents,
  promotionEvents,
  waitForArticles,
  withPending,
  withVersions,
} from "./lib/newsletter.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const CURRENT_PATH = resolve(ROOT, "data/project-metadata.json");

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = { previous: "", plan: "", pending: "", events: "", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--previous") args.previous = String(argv[++index] ?? "");
    else if (arg === "--plan") args.plan = String(argv[++index] ?? "");
    else if (arg === "--pending") args.pending = String(argv[++index] ?? "");
    else if (arg === "--events") args.events = String(argv[++index] ?? "");
    else if (arg === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (args.events ? args.previous || args.plan || args.pending : !args.previous || (args.pending && !args.plan)) {
    throw new Error("use --previous <file> [--plan <file> [--pending <file>]], or --events <file>");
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
 * The events this sync announces, from the snapshot before it and the one now.
 *
 * @param {any} previous
 * @param {any} current
 */
async function findEvents(previous, current) {
  const today = new Date().toISOString().slice(0, 10);
  const markedOnly = Object.entries(PROJECT_SOURCES)
    .filter(([, source]) => source.newsletter === "marked")
    .map(([projectId]) => projectId);
  const events = majorVersionEvents(previous.projects, current.projects, today, markedOnly);

  const client = new GitHubClient({ token: process.env.PORTFOLIO_GITHUB_TOKEN || process.env.GITHUB_TOKEN });
  for (const [projectId, source] of Object.entries(PROJECT_SOURCES)) {
    const defaultBranch = current.projects?.[projectId]?.defaultBranch ?? "main";
    try {
      // Newest first by update time; two pages covers any realistic gap between syncs.
      const pulls = await client.closedPullRequests(source.repo, { maxPages: 2 });
      events.push(
        ...promotionEvents({
          projectId,
          repo: source.repo,
          defaultBranch,
          pulls,
          sinceIso: previous.generatedAt,
          ...(source.promotionBranch ? { promotionBranch: source.promotionBranch } : {}),
          ...(source.newsletter === "marked" ? { mode: "marked" } : {}),
        }),
      );
    } catch (error) {
      // Stop before the metadata commit: a commit without this project's events would
      // move the window past them, and they would never be announced.
      throw new Error(`Could not read pull requests for ${projectId}; nothing committed, the next sync tries again. (${error instanceof Error ? error.message : String(error)})`);
    }
  }

  return acceptableEvents(withVersions(events, current.projects, PROJECT_SOURCES));
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  /** @type {any[]} */
  let accepted;
  if (args.events) {
    const plan = readJson(args.events);
    accepted = Array.isArray(plan?.events) ? plan.events : [];
  } else {
    const previous = readJson(args.previous);
    const current = readJson(CURRENT_PATH);
    accepted = previous && current ? await findEvents(previous, current) : [];
    if (!previous || !current) process.stdout.write("No previous or current snapshot; no new events.\n");
    if (args.pending) {
      const before = accepted.length;
      accepted = withPending(accepted, readJson(args.pending), new Date().toISOString().slice(0, 10));
      if (accepted.length > before) process.stdout.write(`Trying ${accepted.length - before} unsent event(s) again.\n`);
      if (accepted.length > 0) writeFileSync(args.pending, `${JSON.stringify({ events: accepted }, null, 2)}\n`);
      else rmSync(args.pending, { force: true });
    }
    if (args.plan) {
      writeFileSync(args.plan, `${JSON.stringify({ events: accepted }, null, 2)}\n`);
      for (const event of accepted) process.stdout.write(`- ${event.id}: ${event.title}\n`);
      process.stdout.write(`Planned ${accepted.length} event(s); nothing sent yet.\n`);
      // The workflow installs a browser for the release pictures only when there is something to photograph.
      if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `events=${accepted.length}\n`);
      return;
    }
  }
  if (accepted.length === 0) {
    process.stdout.write("No migrations since the last sync.\n");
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
  // Every event is sent, was already announced, or was skipped (listed above) because its
  // project has no topic, so nothing is left to try again.
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "sent=true\n");
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
