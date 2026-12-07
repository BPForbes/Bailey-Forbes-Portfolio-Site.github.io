/**
 * Newsletter events: which repository changes count as a "migration" worth an
 * email to subscribers.
 *
 * Three kinds, all derived from GitHub, never from a project's own claims:
 *
 *   promotion  a pull request merged into a project's default branch since the
 *              last sync that either comes from its promotion branch (develop
 *              by default) or is titled as a promotion of it ("Promote develop
 *              to main ...", the form Flinstone's promotions use when they come
 *              from a helper branch). Projects with neither produce none.
 *   major      a project's synced latestVersion moved to a new major version
 *              that is exactly A.0.0 (Flinstone 5.2.2 -> 6.0.0, say).
 *   marked     any other pull request merged into the default branch that its
 *              author marked as newsletter-worthy (below).
 *
 * The "newsletter-worthy" marker, on a pull request merged into the default
 * branch, is either of:
 *
 *   - the label `newsletter`, or
 *   - a line in the pull request description that starts `Newsletter:`, followed
 *     by one sentence for the email ("Newsletter: Flinstone now boots on ...").
 *
 * The opt-out is the label `no-newsletter`, or the line `Newsletter: skip`. It
 * drops a promotion that would otherwise be announced. A project whose source
 * sets `newsletter: "marked"` announces only marked pull requests: no automatic
 * promotions and no automatic A.0.0 emails.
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

/** Label that marks a merged pull request as worth an email. */
export const NEWSLETTER_LABEL = "newsletter";
/** Label that keeps a merged pull request out of the newsletter. */
export const NO_NEWSLETTER_LABEL = "no-newsletter";
/** "Newsletter: <sentence>" on a line of its own in a pull request description. */
const MARKER_LINE = /^[ \t>*-]*newsletter:[ \t]*(.+)$/gim;
/** Marker values that opt out instead of marking. */
const OPT_OUT_VALUES = new Set(["skip", "no", "none", "false", "off"]);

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
 * @property {"promotion"|"major"|"marked"} kind
 * @property {string} project  Portfolio project id.
 * @property {string} title    One line, plain text.
 * @property {string} href     Link to the change.
 * @property {string} date     ISO date (YYYY-MM-DD).
 * @property {string} [version]  The project's synced version, when known.
 * @property {string} [summary]  The sentence from a `Newsletter:` line, plain text.
 * @property {string} [source]   The project's repository, from scripts/project-sources.mjs.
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
 * The first `Newsletter:` line in a text (a pull request description or a commit
 * message): its one-line value, and whether the value is an opt-out such as `skip`.
 *
 * @param {unknown} text
 * @param {number} [max]  Longest value kept; longer values end in an ellipsis.
 * @returns {{ value: string, optOut: boolean }}
 */
export function markerFromText(text, max = 280) {
  // matchAll, not exec: MARKER_LINE is global, and exec would carry lastIndex between calls.
  const line = typeof text === "string" ? text.matchAll(MARKER_LINE).next().value : undefined;
  const value = line ? oneLine(line[1], max) : "";
  return { value, optOut: isOptOutValue(value) };
}

/** Whether a `Newsletter:` value is an opt-out such as `skip`. @param {string} value */
function isOptOutValue(value) {
  return OPT_OUT_VALUES.has(value.toLowerCase().replace(/[.!]$/, ""));
}

/**
 * How a merged pull request is marked for the newsletter.
 *
 * @param {any} pull  GitHub REST pull object.
 * @returns {{ marked: boolean, optOut: boolean, summary: string }}
 */
export function newsletterMark(pull) {
  const labels = Array.isArray(pull?.labels)
    ? pull.labels.map((label) => String(label?.name ?? label ?? "").trim().toLowerCase())
    : [];
  // Every marker line counts: an opt-out on any of them wins over a summary on another.
  const values = typeof pull?.body === "string"
    ? [...pull.body.matchAll(MARKER_LINE)].map((line) => oneLine(line[1], 280))
    : [];
  const lineOptOut = values.some(isOptOutValue);
  const value = values[0] ?? "";
  const optOut = labels.includes(NO_NEWSLETTER_LABEL) || lineOptOut;
  const marked = !optOut && (labels.includes(NEWSLETTER_LABEL) || Boolean(value));
  return { marked, optOut, summary: marked && !lineOptOut ? value : "" };
}

/**
 * Pull requests merged into the default branch since `sinceIso` that the
 * newsletter announces: promotions (unless opted out or the project is
 * "marked" only) and any pull request marked as newsletter-worthy.
 *
 * @param {object} options
 * @param {string} options.projectId
 * @param {string} options.repo                  "owner/name"
 * @param {string} options.defaultBranch
 * @param {any[]} options.pulls                  GitHub REST pull objects (closed)
 * @param {string|undefined} options.sinceIso    exclusive lower bound on merged_at
 * @param {string} [options.promotionBranch]
 * @param {"auto"|"marked"} [options.mode]       "marked": only marked pull requests
 * @returns {NewsletterEvent[]}
 */
export function promotionEvents(options) {
  const { projectId, repo, defaultBranch, pulls, sinceIso } = options;
  const from = options.promotionBranch ?? DEFAULT_PROMOTION_BRANCH;
  const markedOnly = options.mode === "marked";
  const since = sinceIso ? Date.parse(sinceIso) : Number.NaN;
  /** @type {NewsletterEvent[]} */
  const events = [];
  for (const pull of pulls) {
    if (!pull || typeof pull.merged_at !== "string" || pull.merged_at === "") continue;
    if (pull.base?.ref !== defaultBranch) continue;
    // Only pull requests from the same repository; a fork's "develop" is not this project's.
    // A deleted fork leaves no head repository, so that counts as foreign too.
    if (String(pull.head?.repo?.full_name ?? "").toLowerCase() !== repo.toLowerCase()) continue;
    // With no previous sync there is no window, so nothing old is announced.
    if (Number.isNaN(since) || !(Date.parse(pull.merged_at) > since)) continue;
    const promotion = pull.head?.ref === from || promotionTitle(from).test(String(pull.title ?? ""));
    const mark = newsletterMark(pull);
    if (mark.optOut || !(mark.marked || (promotion && !markedOnly))) continue;
    const href = typeof pull.html_url === "string" ? pull.html_url : `https://github.com/${repo}/pull/${pull.number}`;
    /** @type {NewsletterEvent} */
    const event = {
      // Promotions keep their original id so a broadcast sent before markers existed still counts.
      id: `${promotion ? "promotion" : "marked"}:${repo}#${pull.number}`,
      kind: promotion ? "promotion" : "marked",
      project: projectId,
      title: oneLine(pull.title, 160) || `${from} promoted to ${defaultBranch}`,
      href,
      date: pull.merged_at.slice(0, 10),
    };
    if (mark.summary) event.summary = mark.summary;
    events.push(event);
  }
  return events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/**
 * New A.0.0 versions between two metadata snapshots.
 *
 * @param {Record<string, any>} previousProjects
 * @param {Record<string, any>} currentProjects
 * @param {string} today  YYYY-MM-DD
 * @param {Iterable<string>} [skip]  project ids that announce marked pull requests only
 * @returns {NewsletterEvent[]}
 */
export function majorVersionEvents(previousProjects, currentProjects, today, skip = []) {
  const skipped = new Set(skip);
  /** @type {NewsletterEvent[]} */
  const events = [];
  for (const [projectId, current] of Object.entries(currentProjects ?? {})) {
    if (skipped.has(projectId)) continue;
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
      title: `Version ${version} released`,
      version,
      href: repo ? `https://github.com/${repo}` : "https://bailey-forbes.com/",
      date: today,
    });
  }
  return events.sort((a, b) => a.id.localeCompare(b.id));
}

/** The only repository links the Worker accepts as an event's `source`. */
const SOURCE_PREFIX = "https://github.com/BPForbes/";

/** Versions the Worker accepts. */
export const VERSION_TEXT = /^[0-9A-Za-z.+-]{1,40}$/;

/**
 * Add each project's synced version and, when `sources` maps it to a repository,
 * that repository's address, to events that lack them.
 *
 * @param {NewsletterEvent[]} events
 * @param {Record<string, any>} currentProjects
 * @param {Record<string, { repo?: string }>} [sources]  scripts/project-sources.mjs
 * @returns {NewsletterEvent[]}
 */
export function withVersions(events, currentProjects, sources = {}) {
  return events.map((event) => {
    const out = { ...event };
    const version = currentProjects?.[event.project]?.latestVersion;
    if (!out.version && typeof version === "string" && VERSION_TEXT.test(version)) out.version = version;
    const repo = sources?.[event.project]?.repo;
    if (!out.source && typeof repo === "string" && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(repo)) {
      out.source = `https://github.com/${repo}`;
    }
    return out;
  });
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
  }).map((event) => {
    // The Worker refuses a whole batch over a bad source link, so drop the link instead.
    if (event.source === undefined || event.source.startsWith(SOURCE_PREFIX)) return event;
    const { source, ...rest } = event;
    return rest;
  });
}

/**
 * Wait until each event's release article answers on the live site, so the email
 * never links a page, or shows a picture, that is not deployed yet. Polls every
 * `intervalMs` until `timeoutMs`; an article still missing then keeps its link
 * (it will be live shortly) but loses its picture.
 *
 * @param {Array<NewsletterEvent & { article?: string, image?: object }>} events
 * @param {object} [options]
 * @param {number} [options.timeoutMs]
 * @param {number} [options.intervalMs]
 * @param {(url: string) => Promise<boolean>} [options.isLive]
 * @param {(ms: number) => Promise<void>} [options.sleep]
 * @param {() => number} [options.now]
 * @param {(line: string) => void} [options.log]
 */
export async function waitForArticles(events, options = {}) {
  const {
    timeoutMs = 900000,
    intervalMs = 20000,
    isLive = async (url) => {
      try {
        const response = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(15000) });
        return response.ok;
      } catch {
        return false;
      }
    },
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = () => Date.now(),
    log = () => {},
  } = options;
  // An article counts as live once its picture is too, since both come from one deploy.
  const checks = new Map();
  for (const event of events) {
    if (typeof event.article !== "string" || checks.has(event.article)) continue;
    const image = /** @type {{ src?: string } | undefined} */ (event.image);
    checks.set(event.article, image?.src ? [event.article, image.src] : [event.article]);
  }
  const pending = new Set(checks.keys());
  const deadline = now() + timeoutMs;
  while (pending.size > 0) {
    for (const article of [...pending]) {
      const answers = await Promise.all((checks.get(article) ?? []).map((url) => isLive(url)));
      if (answers.every(Boolean)) pending.delete(article);
    }
    if (pending.size === 0 || now() >= deadline) break;
    await sleep(intervalMs);
  }
  for (const article of pending) log(`! ${article} is not live yet; sending its link without the picture`);
  return events.map((event) => {
    if (typeof event.article !== "string" || !pending.has(event.article) || !event.image) return event;
    const { image: _image, ...rest } = event;
    return rest;
  });
}

/** The most events the Worker accepts in one request (MAX_EVENTS in newsletter-worker/index.mjs). */
export const WORKER_MAX_EVENTS = 20;

/** How long an unsent event is kept for another try, in days. */
export const PENDING_MAX_AGE_DAYS = 30;

/**
 * This run's events plus those an earlier run planned but could not confirm as sent
 * (data/newsletter-pending.json), so a failed send is tried again by the next sync.
 * The Worker skips any event an earlier broadcast already announced, so a retry never
 * emails twice. Events dated more than `maxAgeDays` before `today` are dropped, so a
 * send that keeps failing does not grow the list for ever. A planned event wins over a
 * pending one with the same id.
 *
 * @param {NewsletterEvent[]} planned
 * @param {unknown} pending  The parsed pending file, or undefined.
 * @param {string} today     ISO date (YYYY-MM-DD).
 * @param {number} [maxAgeDays]
 * @returns {NewsletterEvent[]}
 */
export function withPending(planned, pending, today, maxAgeDays = PENDING_MAX_AGE_DAYS) {
  const earlier = /** @type {{ events?: unknown }} */ (pending ?? {}).events;
  if (!Array.isArray(earlier)) return planned;
  const oldest = new Date(Date.parse(`${today}T00:00:00Z`) - maxAgeDays * 86400000).toISOString().slice(0, 10);
  const ids = new Set(planned.map((event) => event.id));
  const kept = earlier.filter(
    (event) =>
      event && typeof event === "object" && typeof event.id === "string" && !ids.has(event.id)
      && typeof event.title === "string" && typeof event.href === "string"
      && typeof event.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(event.date) && event.date >= oldest,
  );
  return acceptableEvents([...kept, ...planned]);
}

/**
 * Split events into requests the Worker accepts (it refuses more than `size` in one).
 *
 * @template T
 * @param {T[]} events
 * @param {number} size
 * @returns {T[][]}
 */
export function batches(events, size) {
  if (!Number.isInteger(size) || size < 1) throw new Error("batch size must be a positive integer");
  const out = [];
  for (let index = 0; index < events.length; index += size) out.push(events.slice(index, index + size));
  return out;
}
