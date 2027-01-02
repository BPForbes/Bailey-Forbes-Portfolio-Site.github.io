import assert from "node:assert/strict";
import { test } from "node:test";

import { timelineEvents } from "../modules/projectMetadata.js";
import { hasMore, linkLabel } from "../modules/timeline.js";

test("an entry's link says what it opens", () => {
  assert.equal(linkLabel("https://github.com/BPForbes/KeyQuorum/commit/0a1b2c3d4e"), "View the commit");
  assert.equal(linkLabel("https://github.com/BPForbes/KeyQuorum/pull/105"), "View the pull request");
  assert.equal(linkLabel("https://github.com/BPForbes/KeyQuorum"), "View on GitHub");
  assert.equal(linkLabel("https://github.com/BPForbes/KeyQuorum/commits/main"), "View on GitHub");
});

test("no entry on the site promises a commit and opens something else", () => {
  for (const { title, href } of timelineEvents()) {
    if (href === undefined) continue;
    const label = linkLabel(href);
    assert.equal(label === "View the commit", href.includes("/commit/"), title);
    assert.equal(label === "View the pull request", href.includes("/pull/"), title);
    assert.equal(new URL(href).host, "github.com", title);
  }
});

test("\"Show details\" is offered only where there is more than the row says", () => {
  assert.equal(hasMore({}), false);
  assert.equal(hasMore({ identity: "pr:BPForbes/KeyQuorum#105" }), true, "the pull request's own text");
  assert.equal(hasMore({ summary: "Ten builds, shown as one." }), true, "a list the row only sums up");
});
