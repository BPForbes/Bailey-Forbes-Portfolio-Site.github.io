#!/usr/bin/env node
/**
 * Tell newsletter subscribers about project migrations found by this sync.
 *
 *   node scripts/newsletter-notify.mjs --previous <old project-metadata.json> [--dry-run]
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

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { PROJECT_SOURCES } from "./project-sources.mjs";
import { GitHubClient } from "./lib/github.mjs";
import { acceptableEvents, majorVersionEvents, promotionEvents, withVersions } from "./lib/newsletter.mjs";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));
const CURRENT_PATH = resolve(ROOT, "data/project-metadata.json");

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = { previous: "", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--previous") args.previous = String(argv[++index] ?? "");
    else if (arg === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!args.previous) throw new Error("--previous <file> is required");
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

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const previous = readJson(args.previous);
  const current = readJson(CURRENT_PATH);
  if (!previous || !current) {
    process.stdout.write("No previous or current snapshot; nothing to announce.\n");
    return;
  }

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
    } catch {
      process.stdout.write(`! could not read pull requests for ${projectId}; skipping it this run\n`);
    }
  }

  const accepted = acceptableEvents(withVersions(events, current.projects, PROJECT_SOURCES));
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

  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ events: accepted }),
    signal: AbortSignal.timeout(60000),
  });
  const result = /** @type {{ message?: string, sent?: string[] }} */ (
    await response.json().catch(() => ({}))
  );
  if (!response.ok) {
    throw new Error(`Newsletter Worker answered ${response.status}: ${result.message ?? "no message"}`);
  }
  process.stdout.write(
    `Newsletter: ${result.message ?? "sent"} (${(result.sent ?? []).length} new event(s)).\n`,
  );
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
