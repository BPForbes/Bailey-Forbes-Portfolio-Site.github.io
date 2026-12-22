/**
 * Topic labels and the filter's pure logic, plus the markup that uses them.
 *
 * The filter matches what a visitor reads: an item's topics are its
 * `.chip[data-topic]` elements. So the pages are checked here too. Every
 * data-topic must be a known id, its chip must say exactly that topic's label,
 * and every filterable item must carry at least one topic.
 */

import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  TOPICS,
  TOPIC_KIND_LABELS,
  matchesSelection,
  applySelection,
  mountCarriedFilter,
  parseTopicsParam,
  presentTopics,
  serializeTopics,
  topicById,
} from "../modules/topics.js";
import { withTopics, carryLinks } from "../modules/topics-carry.js";
import { copyLegacyRedirects } from "../tools/legacy-redirects.mjs";

const PAGES = ["home/index.html", "projects/index.html"];
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("topic ids and labels are unique, and every kind has a label", () => {
  const ids = TOPICS.map((topic) => topic.id);
  const labels = TOPICS.map((topic) => topic.label);
  assert.equal(new Set(ids).size, ids.length, "duplicate id");
  assert.equal(new Set(labels).size, labels.length, "duplicate label");
  for (const topic of TOPICS) {
    assert.match(topic.id, /^[a-z0-9-]+$/, `${topic.id} is not a slug`);
    assert.ok(TOPIC_KIND_LABELS[topic.kind], `${topic.id} has an unknown kind`);
  }
});

test("matching is OR across the selection, and nothing selected matches everything", () => {
  assert.equal(matchesSelection(["rust"], new Set()), true);
  assert.equal(matchesSelection([], new Set()), true);
  assert.equal(matchesSelection(["rust", "sqlite"], new Set(["sqlite"])), true);
  assert.equal(matchesSelection(["rust"], new Set(["typescript", "rust"])), true);
  assert.equal(matchesSelection(["c"], new Set(["rust"])), false);
  assert.equal(matchesSelection([], new Set(["rust"])), false);
});

test("the URL parameter keeps known ids only, in canonical order, once each", () => {
  assert.deepEqual(parseTopicsParam(""), []);
  assert.deepEqual(parseTopicsParam("?topics="), []);
  assert.deepEqual(parseTopicsParam("?topics=rust"), ["rust"]);
  assert.deepEqual(parseTopicsParam("?topics=cloudflare,Rust,rust,nonsense"), ["rust", "cloudflare"]);
  assert.deepEqual(parseTopicsParam("?other=1&topics=%20security%20"), ["security"]);
  const roundTrip = new Set(["security", "c", "cloudflare"]);
  assert.equal(serializeTopics(roundTrip), "c,cloudflare,security");
  assert.deepEqual(parseTopicsParam(`?topics=${serializeTopics(roundTrip)}`), ["c", "cloudflare", "security"]);
  assert.equal(serializeTopics(new Set()), "");
});

for (const page of PAGES) {
  test(`${page}: every topic chip is a known topic and says its label`, () => {
    const html = read(page);
    const chips = [...html.matchAll(/<span class="chip" data-topic="([^"]+)">([^<]*)<\/span>/g)];
    assert.ok(chips.length > 0, "no topic chips found");
    const stray = [...html.matchAll(/data-topic="([^"]+)"/g)].length - chips.length;
    assert.equal(stray, 0, "a data-topic is used on something other than a plain chip");
    for (const [, id, text] of chips) {
      const topic = topicById(id);
      assert.ok(topic, `unknown topic id "${id}"`);
      assert.equal(text, topic.label, `chip for "${id}" says "${text}"`);
    }
  });

  test(`${page}: every filter item carries at least one topic`, () => {
    const html = read(page);
    const items = html.split(/(?=<(?:article|li)\b[^>]*\bdata-filter-item\b)/).slice(1);
    assert.ok(items.length > 0, "no filter items");
    for (const item of items) {
      // Close on the item's own tag: a role entry holds <li> bullets of its own.
      const tag = /^<(article|li)\b/.exec(item)[1];
      const body = item.slice(0, item.indexOf(`</${tag}>`, tag === "li" ? item.indexOf("</a>") : 0));
      assert.match(body, /data-topic="/, `filter item without a topic: ${body.slice(0, 120)}`);
    }
  });
}

test("home has the one filter control, and it starts hidden without script", () => {
  assert.match(read("home/index.html"), /data-topic-filter[^>]*\bhidden\b/);
});

test("projects has no control, only a banner that starts hidden and announces itself", () => {
  const html = read("projects/index.html");
  assert.doesNotMatch(html, /data-topic-filter/);
  assert.match(html, /<p class="topic-banner" role="status" data-topic-banner hidden>/);
});

// A minimal element: enough of the DOM for the pure matching code.
function fakeItem(topics) {
  const chips = topics.map((id) => ({
    dataset: { topic: id },
    matched: false,
    toggleAttribute(_name, on) {
      this.matched = on;
    },
  }));
  return { hidden: false, chips, querySelectorAll: () => chips };
}

test("applySelection hides non-matching items, marks chips and reports the empty line", () => {
  const a = fakeItem(["c", "react"]);
  const b = fakeItem(["rust"]);
  const empty = { hidden: true };
  const groups = [{ group: {}, empty, noun: "project", members: [a, b] }];
  assert.equal(applySelection(groups, new Set(["rust"])), 1);
  assert.deepEqual([a.hidden, b.hidden], [true, false]);
  assert.equal(b.chips[0].matched, true);
  assert.equal(empty.hidden, true);
  assert.equal(applySelection(groups, new Set(["java"])), 0);
  assert.equal(empty.hidden, false);
  assert.equal(applySelection(groups, new Set()), 2);
  assert.deepEqual([a.hidden, b.hidden, empty.hidden], [false, false, true]);
});

test("presentTopics counts each topic once per item", () => {
  const items = [fakeItem(["c", "c", "react"]), fakeItem(["c"])];
  const root = { querySelectorAll: () => items };
  assert.deepEqual([...presentTopics(root)], [["c", 2], ["react", 1]]);
});

test("withTopics sets, replaces and removes the query and keeps the fragment", () => {
  const base = "https://bailey-forbes.com/home/";
  assert.equal(withTopics("/projects/", base, "c,react"), "/projects/?topics=c,react");
  assert.equal(withTopics("/projects/?x=1#about", base, "c"), "/projects/?x=1&topics=c#about");
  assert.equal(withTopics("/projects/?topics=rust#about", base, "c"), "/projects/?topics=c#about");
  assert.equal(withTopics("/projects/?topics=rust", base, ""), "/projects/");
  assert.equal(withTopics("../projects/emr/", base, "c"), "/projects/emr/?topics=c");
});

test("withTopics leaves external, PDF, mailto and fragment-only links alone", () => {
  const base = "https://bailey-forbes.com/home/";
  for (const href of ["https://github.com/BPForbes", "mailto:a@b.c", "tel:123", "/resume.pdf", "#story", ""]) {
    assert.equal(withTopics(href, base, "c"), undefined, href);
  }
});

test("legacy redirect stubs forward the query and fragment", () => {
  for (const id of ["emr", "flinstone", "homework-central", "keyquorum", "qpu"]) {
    assert.ok(
      read(`projects/${id}.html`).includes(`location.replace('/projects/${id}/' + location.search + location.hash)`),
      id,
    );
  }
  assert.ok(read("timeline/index.html").includes('location.replace("/projects/" + location.search + location.hash)'));
});

test("the build copies the timeline redirect to its old root address", () => {
  const out = mkdtempSync(join(tmpdir(), "legacy-"));
  try {
    copyLegacyRedirects(fileURLToPath(new URL("..", import.meta.url)), out);
    assert.equal(readFileSync(join(out, "timeline.html"), "utf8"), read("timeline/index.html"));
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});

test("every topic is used somewhere on the site", () => {
  const html = PAGES.map(read).join("\n");
  const unused = TOPICS.filter((topic) => !html.includes(`data-topic="${topic.id}"`)).map((t) => t.id);
  assert.deepEqual(unused, [], "topics defined but never tagged");
});

test("withTopics run twice gives the same href", () => {
  const base = "https://bailey-forbes.com/home/";
  for (const href of ["/projects/", "/projects/?x=1#about", "../projects/emr/"]) {
    const once = withTopics(href, base, "c,react");
    assert.equal(withTopics(once, base, "c,react"), once, href);
  }
});

function fakeLink(href, extra = {}) {
  const attrs = { href };
  return {
    target: "",
    hasAttribute: (name) => name in extra,
    getAttribute: (name) => attrs[name] ?? null,
    setAttribute: (name, value) => {
      attrs[name] = value;
    },
    attrs,
    ...extra,
  };
}

function withFakeWindow(search, run) {
  const saved = { window: globalThis.window, document: globalThis.document };
  globalThis.window = {
    location: { href: `https://bailey-forbes.com/projects/${search}`, search },
    addEventListener() {},
  };
  try {
    return run();
  } finally {
    globalThis.window = saved.window;
    globalThis.document = saved.document;
  }
}

test("carryLinks rewrites eligible links, skips the rest, and is idempotent", () => {
  const home = fakeLink("/home/");
  const external = fakeLink("https://github.com/BPForbes");
  const blank = fakeLink("/projects/emr/", { target: "_blank" });
  const download = fakeLink("/projects/emr/", { download: "" });
  const root = { querySelectorAll: () => [home, external, blank, download] };
  withFakeWindow("", () => {
    carryLinks("c,react", root);
    carryLinks("c,react", root);
  });
  assert.equal(home.attrs.href, "/home/?topics=c,react");
  assert.equal(external.attrs.href, "https://github.com/BPForbes");
  assert.equal(blank.attrs.href, "/projects/emr/");
  assert.equal(download.attrs.href, "/projects/emr/");
  withFakeWindow("", () => carryLinks("", root));
  assert.equal(home.attrs.href, "/home/");
});

function carriedDocument(search, items) {
  const banner = { hidden: true, textContent: "" };
  const group = {
    dataset: { filterNoun: "project" },
    contains: (item) => items.includes(item),
    after() {},
  };
  const document = {
    createElement: () => ({ hidden: true }),
    querySelector: (selector) => (selector === "[data-topic-banner]" ? banner : null),
    querySelectorAll: (selector) => (selector === "[data-filter-item]" ? items : selector === "[data-filter-group]" ? [group] : []),
  };
  banner.querySelector = () => null;
  return { banner, document };
}

test("mountCarriedFilter fills the banner from ?topics=, drops unknown ids and unhides it", () => {
  const items = [fakeItem(["c"]), fakeItem(["rust"]), fakeItem(["rust"])];
  const { banner, document } = carriedDocument("?topics=rust,nonsense,java", items);
  withFakeWindow("?topics=rust,nonsense,java", () => {
    globalThis.document = document;
    mountCarriedFilter();
  });
  assert.equal(banner.hidden, false);
  assert.match(banner.textContent, /^Showing 2 of 3 projects tagged Rust\.$/);
  assert.deepEqual(items.map((item) => item.hidden), [true, false, false]);
});

test("mountCarriedFilter leaves the banner hidden when no known topic is selected", () => {
  const items = [fakeItem(["c"])];
  const { banner, document } = carriedDocument("?topics=nonsense", items);
  withFakeWindow("?topics=nonsense", () => {
    globalThis.document = document;
    mountCarriedFilter();
  });
  assert.equal(banner.hidden, true);
  assert.equal(items[0].hidden, false);
});
