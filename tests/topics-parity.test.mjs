/**
 * The Worker has no build step, so its topic labels are a copy of src/topics.ts.
 * This test fails when the two lists differ in ids or words.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { TOPICS } from "../modules/topics.js";
import { TOPIC_LABELS } from "../newsletter-worker/topics.mjs";

test("the Worker's topic labels match the site's topics", () => {
  assert.deepEqual(Object.keys(TOPIC_LABELS).sort(), TOPICS.map((topic) => topic.id).sort());
  for (const topic of TOPICS) assert.equal(TOPIC_LABELS[topic.id], topic.label);
});
