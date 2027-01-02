/**
 * Newsletter events: what the sync emails subscribers about, and how a plan is kept,
 * checked and split into requests.
 *
 * A project emails its subscribers by changing the newsletter file in its repository
 * (scripts/lib/newsletter-file.mjs). Nothing in a pull request's title, description or
 * labels sends a project email. The markers below are for the Experience section only
 * (scripts/experience-notify.mjs).
 *
 * Each event carries a stable id. The newsletter Worker names each broadcast
 * after the ids it announces and checks those names before sending, so a sync
 * that runs twice over the same window cannot email twice.
 *
 * Pure functions only; the network lives in scripts/newsletter-notify.mjs.
 */

/** Label on a pull request that keeps its Experience change out of the newsletter. */
export const NO_NEWSLETTER_LABEL = "no-newsletter";
/** "Newsletter: <sentence>" on a line of its own in a commit message. */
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
 * @property {string} id       Stable identity, e.g. "file:BPForbes/X#0a1b2c3d4e5f6a7b".
 * @property {"promotion"|"major"|"marked"} kind  A newsletter file is "marked".
 * @property {string} project  Portfolio project id.
 * @property {string} title    One line, plain text.
 * @property {string} href     Link to the change.
 * @property {string} date     ISO date (YYYY-MM-DD).
 * @property {string} [version]  The project's synced version, when known.
 * @property {string} [summary]  One sentence, plain text. Newsletter files carry none.
 * @property {string} [source]   The project's repository, from scripts/project-sources.mjs.
 * @property {import("./newsletter-file.mjs").EmailFile} [file]  The whole email, from the newsletter file.
 */

/** @param {unknown} value @param {number} max */
function oneLine(value, max) {
  const text = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * The first `Newsletter:` line in a text (a commit message): its one-line value, and whether the value is an opt-out such as `skip`.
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
 * (it will be live shortly) but loses its picture, and a newsletter file is marked
 * `waiting`, since its formulas and diagrams are part of what it says.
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
    const pictures = /** @type {{ pictures?: string[] } | undefined} */ (event.file)?.pictures ?? [];
    checks.set(event.article, [event.article, ...(image?.src ? [image.src] : []), ...pictures]);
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
  for (const article of pending) log(`! ${article} is not live yet; ${events.some((event) => event.article === article && event.file) ? "its newsletter waits" : "sending its link without the picture"}`);
  return events.map((event) => {
    if (typeof event.article !== "string" || !pending.has(event.article)) return event;
    if (event.file) return { ...event, waiting: true };
    if (!event.image) return event;
    const { image: _image, ...rest } = event;
    return rest;
  });
}

/**
 * Whether an event can go out now. A newsletter file is ready once it is an email
 * (scripts/release-pages.mjs) and waitForArticles() found its page and pictures live.
 *
 * @param {NewsletterEvent & { waiting?: boolean }} event
 */
export const isReady = (event) => !event.file || ("html" in event.file && !event.waiting);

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
 * pending one with the same id, and a project's new newsletter file over its unsent one.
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
  const replaced = new Set(planned.filter((event) => event.file).map((event) => event.project));
  const kept = earlier.filter(
    (event) =>
      event && typeof event === "object" && typeof event.id === "string" && !ids.has(event.id)
      && !(event.file && replaced.has(event.project))
      && typeof event.title === "string" && typeof event.href === "string"
      && typeof event.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(event.date) && event.date >= oldest,
  );
  return acceptableEvents([...kept, ...planned]);
}

/**
 * Split events into requests the Worker accepts: at most `size` in one, and a newsletter
 * file, which can be large, in a request of its own.
 *
 * @template {{ file?: unknown }} T
 * @param {T[]} events
 * @param {number} size
 * @returns {T[][]}
 */
export function batches(events, size) {
  if (!Number.isInteger(size) || size < 1) throw new Error("batch size must be a positive integer");
  const out = events.filter((event) => event.file).map((event) => [event]);
  const rest = events.filter((event) => !event.file);
  for (let index = 0; index < rest.length; index += size) out.push(rest.slice(index, index + size));
  return out;
}
