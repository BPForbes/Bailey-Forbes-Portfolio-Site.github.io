/**
 * Carries the topic selection between pages. The selection lives in the
 * `?topics=` query of the current URL; every same-site page link gets the same
 * query (or loses it when nothing is selected), so the choice made on home
 * follows the visitor without any storage.
 */

import { parseTopicsParam, serializeTopics, TOPIC_FILTER_CHANGE, type TopicFilterChange } from "./topics.js";

const CARRYING_SCHEMES = new Set(["http:", "https:"]);

/**
 * The link with `topics` set to `value`, or removed when `value` is empty. The
 * fragment is kept. Returns undefined for a link that must not change: another
 * origin, a non-web scheme, a PDF, a download, or a fragment-only link.
 */
export function withTopics(href: string, base: string, value: string): string | undefined {
  const raw = href.trim();
  if (raw === "" || raw.startsWith("#")) return undefined;
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return undefined;
  }
  if (!CARRYING_SCHEMES.has(url.protocol) || url.origin !== new URL(base).origin) return undefined;
  if (url.pathname.toLowerCase().endsWith(".pdf")) return undefined;
  if (value) url.searchParams.set("topics", value);
  else url.searchParams.delete("topics");
  // Commas are legal in a query; keep the link readable (?topics=rust,c).
  return `${url.pathname}${url.search.replace(/%2C/gi, ",")}${url.hash}`;
}

/** Rewrite every eligible link under `root` to carry `value`. Safe to run again. */
export function carryLinks(value: string, root: ParentNode = document): void {
  const base = window.location.href;
  root.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((link) => {
    if (link.hasAttribute("download") || link.target === "_blank") return;
    const next = withTopics(link.getAttribute("href") ?? "", base, value);
    if (next !== undefined) link.setAttribute("href", next);
  });
}

/** Carry the URL's selection now, and again whenever the home control changes it. */
export function mountTopicCarry(): void {
  carryLinks(serializeTopics(new Set(parseTopicsParam(window.location.search))));
  document.addEventListener(TOPIC_FILTER_CHANGE, (event) => {
    const { selected } = (event as CustomEvent<TopicFilterChange>).detail;
    carryLinks(serializeTopics(new Set(selected)));
  });
}
