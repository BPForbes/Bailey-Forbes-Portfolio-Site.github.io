import { parseTopicsParam, serializeTopics, TOPIC_FILTER_CHANGE } from "./topics.js";
const CARRYING_SCHEMES = /* @__PURE__ */ new Set(["http:", "https:"]);
function withTopics(href, base, value) {
  const raw = href.trim();
  if (raw === "" || raw.startsWith("#")) return void 0;
  let url;
  try {
    url = new URL(raw, base);
  } catch {
    return void 0;
  }
  if (!CARRYING_SCHEMES.has(url.protocol) || url.origin !== new URL(base).origin) return void 0;
  if (url.pathname.toLowerCase().endsWith(".pdf")) return void 0;
  if (value) url.searchParams.set("topics", value);
  else url.searchParams.delete("topics");
  return `${url.pathname}${url.search.replace(/%2C/gi, ",")}${url.hash}`;
}
function carryLinks(value, root = document) {
  const base = window.location.href;
  root.querySelectorAll("a[href]").forEach((link) => {
    if (link.hasAttribute("download") || link.target === "_blank") return;
    const next = withTopics(link.getAttribute("href") ?? "", base, value);
    if (next !== void 0) link.setAttribute("href", next);
  });
}
function mountTopicCarry() {
  carryLinks(serializeTopics(new Set(parseTopicsParam(window.location.search))));
  document.addEventListener(TOPIC_FILTER_CHANGE, (event) => {
    const { selected } = event.detail;
    carryLinks(serializeTopics(new Set(selected)));
  });
}
export {
  carryLinks,
  mountTopicCarry,
  withTopics
};
