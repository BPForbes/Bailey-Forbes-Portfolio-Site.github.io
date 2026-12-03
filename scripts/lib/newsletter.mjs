/**
 * Newsletter events: which repository changes count as a "migration" worth an
 * email to subscribers.
 *
 * Two kinds, both derived from GitHub, never from a project's own claims:
 *
 *   promotion  a pull request merged into a project's default branch since the
 *              last sync that either comes from its promotion branch (develop
 *              by default) or is titled as a promotion of it ("Promote develop
 *              to main ...", the form Flinstone's promotions use when they come
 *              from a helper branch). Projects with neither produce none.
 *   major      a project's synced latestVersion moved to a new major version
 *              that is exactly A.0.0 (Flinstone 5.2.2 -> 6.0.0, say).
 *
 * Each event carries a stable id. The newsletter Worker names each broadcast
 * after the ids it announces and checks those names before sending, so a sync
 * that runs twice over the same window cannot email twice.
 *
 * Pure functions only; the network lives in scripts/newsletter-notify.mjs.
 */

import { parseSemver } from "./version.mjs";

/** Default branch a project promotes from. Overridable per project. */
export const DEFAULT_PROMOTION_BRANCH = "develop";

/** Event ids the Worker accepts: letters, digits and a few separators. */
export const EVENT_ID = /^[A-Za-z0-9:._#/-]{1,200}$/;

/** Hosts an event link may point at. The Worker enforces the same list. */
export const ALLOWED_LINK_PREFIXES = Object.freeze([
  "https://github.com/BPForbes/",
  "https://bailey-forbes.com/",
]);

/**
 * @typedef {object} NewsletterEvent
 * @property {string} id       Stable identity, e.g. "promotion:BPForbes/X#371".
 * @property {"promotion"|"major"} kind
 * @property {string} project  Portfolio project id.
 * @property {string} title    One line, plain text.
 * @property {string} href     Link to the change.
 * @property {string} date     ISO date (YYYY-MM-DD).
 */

/** "Promote develop ..." at the start of a title, for branch `from`. @param {string} from */
function promotionTitle(from) {
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^\\s*promote\\s+${escaped}\\b`, "i");
}

/** @param {unknown} value @param {number} max */
function oneLine(value, max) {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Merged promotion pull requests since `sinceIso`.
 *
 * @param {object} options
 * @param {string} options.projectId
 * @param {string} options.repo                  "owner/name"
 * @param {string} options.defaultBranch
 * @param {any[]} options.pulls                  GitHub REST pull objects (closed)
 * @param {string|undefined} options.sinceIso    exclusive lower bound on merged_at
 * @param {string} [options.promotionBranch]
 * @returns {NewsletterEvent[]}
 */
export function promotionEvents(options) {
  const { projectId, repo, defaultBranch, pulls, sinceIso } = options;
  const from = options.promotionBranch ?? DEFAULT_PROMOTION_BRANCH;
  const since = sinceIso ? Date.parse(sinceIso) : Number.NaN;
  /** @type {NewsletterEvent[]} */
  const events = [];
  for (const pull of pulls) {
    if (!pull || typeof pull.merged_at !== "string" || pull.merged_at === "") continue;
    if (pull.base?.ref !== defaultBranch) continue;
    if (pull.head?.ref !== from && !promotionTitle(from).test(String(pull.title ?? ""))) continue;
    // Only promotions from the same repository; a fork's "develop" is not this project's.
    if (pull.head?.repo?.full_name && pull.head.repo.full_name.toLowerCase() !== repo.toLowerCase()) continue;
    // With no previous sync there is no window, so nothing old is announced.
    if (Number.isNaN(since) || !(Date.parse(pull.merged_at) > since)) continue;
    const href = typeof pull.html_url === "string" ? pull.html_url : `https://github.com/${repo}/pull/${pull.number}`;
    events.push({
      id: `promotion:${repo}#${pull.number}`,
      kind: "promotion",
      project: projectId,
      title: oneLine(pull.title, 160) || `${from} promoted to ${defaultBranch}`,
      href,
      date: pull.merged_at.slice(0, 10),
    });
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/**
 * New A.0.0 versions between two metadata snapshots.
 *
 * @param {Record<string, any>} previousProjects
 * @param {Record<string, any>} currentProjects
 * @param {string} today  YYYY-MM-DD
 * @returns {NewsletterEvent[]}
 */
export function majorVersionEvents(previousProjects, currentProjects, today) {
  /** @type {NewsletterEvent[]} */
  const events = [];
  for (const [projectId, current] of Object.entries(currentProjects ?? {})) {
    const next = parseSemver(current?.latestVersion);
    const before = parseSemver(previousProjects?.[projectId]?.latestVersion);
    // A project seen for the first time is not a migration.
    if (!next || !before || next.prerelease) continue;
    if (next.minor !== 0 || next.patch !== 0 || next.major <= before.major) continue;
    const version = `${next.major}.0.0`;
    const repo = typeof current.repository === "string" ? current.repository : "";
    events.push({
      id: `major:${projectId}:${version}`,
      kind: "major",
      project: projectId,
      title: `${projectId} ${version} released`,
      href: repo ? `https://github.com/${repo}` : "https://bailey-forbes.com/",
      date: today,
    });
  }
  return events.sort((a, b) => a.id.localeCompare(b.id));
}

/**
 * Drop events the Worker would refuse, so one bad title cannot block the rest.
 *
 * @param {NewsletterEvent[]} events
 * @returns {NewsletterEvent[]}
 */
export function acceptableEvents(events) {
  const seen = new Set();
  return events.filter((event) => {
    if (!EVENT_ID.test(event.id) || seen.has(event.id)) return false;
    if (!ALLOWED_LINK_PREFIXES.some((prefix) => event.href.startsWith(prefix))) return false;
    if (!event.title) return false;
    seen.add(event.id);
    return true;
  });
}
