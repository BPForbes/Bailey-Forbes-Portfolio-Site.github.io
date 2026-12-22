#!/usr/bin/env node
/**
 * Tell newsletter subscribers about a change to the Experience section.
 *
 *   node scripts/experience-notify.mjs --before <sha> --after <sha> [--dry-run]
 *
 * Reads home/index.html at both commits (`git show <sha>:home/index.html`),
 * parses and diffs the two with scripts/lib/experience-diff.mjs, and sends every
 * event of the push as ONE request to the newsletter Worker:
 *
 *   POST <experience endpoint>   Authorization: Bearer <NEWSLETTER_SEND_TOKEN>
 *   { "events": [...], "note": "From Bailey ...", "resume": true }
 *
 * `note` and `resume` are left out when they do not apply.
 *
 * Endpoint: there is no separate variable. It is NEWSLETTER_SEND_URL with its
 * trailing `/send` replaced by `/experience` (.../api/newsletter/send becomes
 * .../api/newsletter/experience). The URL must be https and end in `/send`;
 * anything else is refused.
 *
 * Sends only when EXPERIENCE_SWITCH is exactly "on" (the workflow maps the
 * repository variable NEWSLETTER_EXPERIENCE into it), the URL and token exist,
 * and --dry-run is not set. Otherwise it prints what it would send (no secrets)
 * and exits 0.
 *
 * Nothing is sent when
 *   - `before` is all zeros, empty, unreachable, or has no home/index.html
 *     or its roles have no ids yet (no baseline to compare with);
 *   - the push has no experience event (a bailey-forbes-resume.pdf change on its
 *     own is not news; with an event it adds the "Résumé (PDF)" link);
 *   - a commit message in the push has the line `Newsletter: skip`, or the pull
 *     request that produced the push carries the label `no-newsletter`.
 *
 * A removed role is logged and never emailed. A line `Newsletter: <sentence>` in
 * a commit message becomes the email's "From Bailey" note, cut to 300 characters
 * at a word boundary; the Worker escapes it. Marker rules live in
 * scripts/lib/newsletter.mjs.
 *
 * `run(deps)` takes the git reader, the label lookup, fetch and the diff
 * functions as parameters so the tests need no repository and no network.
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { NO_NEWSLETTER_LABEL, markerFromText } from "./lib/newsletter.mjs";

export const EXPERIENCE_PAGE = "home/index.html";
export const RESUME_PDF = "bailey-forbes-resume.pdf";
/** Longest "From Bailey" note, the same limit the Worker applies. */
export const NOTE_MAX = 300;
/** Marker values are read in full here and cut to NOTE_MAX at a word boundary. */
const MARKER_READ_MAX = 2000;
const ZERO_SHA = /^0+$/;
const SHA = /^[0-9a-f]{7,64}$/i;
const POST_TIMEOUT_MS = 60000;
const API_TIMEOUT_MS = 15000;
const SWITCH_ON = "on";

/**
 * The Worker's experience endpoint, derived from the send URL.
 *
 * @param {string} sendUrl
 * @returns {string}
 */
export function experienceEndpoint(sendUrl) {
  let url;
  try {
    url = new URL(sendUrl);
  } catch {
    throw new Error("NEWSLETTER_SEND_URL is not a valid URL");
  }
  if (url.protocol !== "https:") throw new Error("NEWSLETTER_SEND_URL must be https");
  if (!url.pathname.endsWith("/send")) throw new Error("NEWSLETTER_SEND_URL must end in /send");
  url.pathname = `${url.pathname.slice(0, -"/send".length)}/experience`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

/**
 * Cut `text` to at most `max` characters at a word boundary, adding an ellipsis.
 *
 * @param {string} text
 * @param {number} [max]
 * @returns {string}
 */
export function capNote(text, max = NOTE_MAX) {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const room = flat.slice(0, max - 1);
  const lastSpace = room.lastIndexOf(" ");
  return `${(lastSpace > 0 ? room.slice(0, lastSpace) : room).replace(/[\s,;:.-]+$/, "")}…`;
}

/**
 * What the commit messages of the push say about the newsletter.
 *
 * @param {string[]} messages
 * @returns {{ skip: boolean, note: string }}
 */
export function readCommitMarkers(messages) {
  let note = "";
  for (const message of messages) {
    for (const line of message.split(/\r?\n/)) {
      const { value, optOut } = markerFromText(line, MARKER_READ_MAX);
      if (optOut) return { skip: true, note: "" };
      if (value && !note) note = capNote(value);
    }
  }
  return { skip: false, note };
}

/** @param {string[]} argv */
export function parseArgs(argv) {
  const args = { before: "", after: "", dryRun: false };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--before") args.before = argv[++index] ?? "";
    else if (flag === "--after") args.after = argv[++index] ?? "";
    else if (flag === "--dry-run") args.dryRun = true;
    else throw new Error(`Unknown argument: ${flag}`);
  }
  return args;
}

/**
 * @param {string[]} gitArgs
 * @returns {{ ok: boolean, out: string }}
 */
function git(gitArgs) {
  const result = spawnSync("git", gitArgs, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return { ok: result.status === 0, out: result.stdout ?? "" };
}

/** The real git reader. Every value is validated before it reaches git. */
export const gitReader = {
  /** @param {string} sha @returns {string|null} */
  pageAt(sha) {
    const result = git(["show", `${sha}:${EXPERIENCE_PAGE}`]);
    return result.ok ? result.out : null;
  },
  /** @param {string} before @param {string} after */
  resumeChanged(before, after) {
    const result = git(["diff", "--name-only", before, after, "--", RESUME_PDF]);
    return result.ok && result.out.trim() !== "";
  },
  /** @param {string} before @param {string} after @returns {string[]} */
  messages(before, after) {
    const result = git(["log", "--format=%B%x00", `${before}..${after}`]);
    return result.ok ? result.out.split("\0").map((message) => message.trim()).filter(Boolean) : [];
  },
};

/**
 * Labels of the pull requests that produced `after`.
 *
 * @param {{ repository?: string, sha: string, token?: string }} options
 * @returns {Promise<string[]>}
 */
export async function pullLabels({ repository, sha, token }) {
  if (!repository) throw new Error("no repository to look the pull request up in");
  const headers = { Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`https://api.github.com/repos/${repository}/commits/${sha}/pulls`, {
    headers,
    signal: AbortSignal.timeout(API_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  const pulls = await response.json();
  return (Array.isArray(pulls) ? pulls : []).flatMap((pull) =>
    Array.isArray(pull?.labels) ? pull.labels.map((label) => String(label?.name ?? "").toLowerCase()) : [],
  );
}

/** @param {string} before */
function hasBaselineSha(before) {
  return before !== "" && !ZERO_SHA.test(before) && SHA.test(before);
}

/**
 * @typedef {object} Deps
 * @property {{ before: string, after: string, dryRun: boolean }} args
 * @property {Record<string, string|undefined>} env
 * @property {typeof gitReader} git
 * @property {(options: object) => Promise<string[]>} labels
 * @property {typeof fetch} fetch
 * @property {{ parseExperience: Function, diffExperience: Function }} experience
 * @property {(line: string) => void} log
 */

/**
 * Work out what to send, then send it (or say what would be sent).
 *
 * @param {Deps} deps
 * @returns {Promise<{ sent: boolean, request?: object }>}
 */
export async function run(deps) {
  const { args, env, log } = deps;
  const none = { sent: false };
  if (!hasBaselineSha(args.before)) {
    log("No baseline (before is empty or all zeros); nothing sent.");
    return none;
  }
  if (!SHA.test(args.after)) throw new Error("--after must be a commit sha");

  const beforeHtml = deps.git.pageAt(args.before);
  if (beforeHtml === null) {
    log(`No baseline (${args.before} is unreachable or has no ${EXPERIENCE_PAGE}); nothing sent.`);
    return none;
  }
  // The page from before the roles had ids (the change that adds this workflow) cannot be compared.
  if (/<article\b/.test(beforeHtml) && !/<article\b[^>]*\bid="role-/.test(beforeHtml)) {
    log(`No baseline (${args.before} has no role ids in ${EXPERIENCE_PAGE}); nothing sent.`);
    return none;
  }
  const afterHtml = deps.git.pageAt(args.after);
  if (afterHtml === null) throw new Error(`Cannot read ${EXPERIENCE_PAGE} at ${args.after}`);

  const { parseExperience, diffExperience } = deps.experience;
  const diff = diffExperience(parseExperience(beforeHtml), parseExperience(afterHtml));
  for (const role of diff.removed ?? []) log(`Removed role ${role.id ?? role}: logged, never emailed.`);
  if (diff.events.length === 0) {
    log("No experience events in this push; nothing sent.");
    return none;
  }

  const markers = readCommitMarkers(deps.git.messages(args.before, args.after));
  const url = env.NEWSLETTER_SEND_URL ?? "";
  const token = env.NEWSLETTER_SEND_TOKEN ?? "";
  const dry = args.dryRun || env.DRY_RUN === "true";
  const enabled = env.EXPERIENCE_SWITCH === SWITCH_ON;
  const live = !dry && enabled && Boolean(url) && Boolean(token);
  let skip = markers.skip;
  // The label lookup matters only for a real send, and a real send needs it: an email cannot be
  // taken back, so when the opt-out cannot be checked the run stops instead of sending.
  if (!skip && live) {
    try {
      const labels = await deps.labels({ repository: env.REPOSITORY, sha: args.after, token: env.GITHUB_TOKEN });
      skip = labels.includes(NO_NEWSLETTER_LABEL);
    } catch (error) {
      throw new Error(`Cannot confirm the no-newsletter label (${error instanceof Error ? error.message : error}); nothing sent.`);
    }
  }
  if (skip) {
    log("Opted out (Newsletter: skip or the no-newsletter label); nothing sent.");
    return none;
  }

  const request = { events: deps.experience.toWorkerEvents(diff.events) };
  if (markers.note) request.note = markers.note;
  if (deps.git.resumeChanged(args.before, args.after)) request.resume = true;

  if (!live) {
    log(`Experience update: ${diff.events.length} event(s).`);
    log(JSON.stringify(request, null, 2));
    log(
      dry
        ? "Dry run; nothing sent."
        : enabled
          ? "Newsletter is not configured; nothing sent."
          : "Experience emails are switched off (NEWSLETTER_EXPERIENCE is not on); nothing sent.",
    );
    return { sent: false, request };
  }

  const response = await deps.fetch(experienceEndpoint(url), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal: AbortSignal.timeout(POST_TIMEOUT_MS),
  });
  const result = /** @type {{ message?: string }} */ (await response.json().catch(() => ({})));
  if (!response.ok) {
    throw new Error(`Newsletter Worker answered ${response.status}: ${result.message ?? "no message"}`);
  }
  log(`Experience update: ${result.message ?? "sent"} (${diff.events.length} event(s)).`);
  return { sent: true, request };
}

async function main() {
  const experience = await import("./lib/experience-diff.mjs");
  await run({
    args: parseArgs(process.argv.slice(2)),
    env: process.env,
    git: gitReader,
    labels: pullLabels,
    fetch,
    experience,
    log: (line) => process.stdout.write(`${line}\n`),
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
