import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { diffExperience, parseExperience, toWorkerEvents } from "../scripts/lib/experience-diff.mjs";
import worker from "../newsletter-worker/index.mjs";

const page = readFileSync(new URL("../home/index.html", import.meta.url), "utf8");

/** The real page with the first bullet of the first role extended, as an edit to the page would. */
function edited() {
  const bullet = parseExperience(page).roles[0].bullets[0];
  return page.replace(bullet, `${bullet} Extended.`);
}

test("what the notifier builds from the real page is accepted by the Worker route", async (t) => {
  const events = toWorkerEvents(diffExperience(parseExperience(page), parseExperience(edited())).events);
  assert.ok(events.length > 0);

  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    const target = new URL(String(url));
    calls.push({ route: `${options?.method ?? "GET"} ${target.pathname}`, body: options?.body ? JSON.parse(options.body) : undefined });
    if ((options?.method ?? "GET") === "GET") return Response.json({ data: [], has_more: false });
    return Response.json({ id: "ok" });
  });
  const env = {
    RESEND_API_KEY: "test-only",
    NEWSLETTER_FROM: "updates@example.com",
    NEWSLETTER_SEND_TOKEN: "test-send-token",
    NEWSLETTER_CONFIRM_KEY: "test-confirm-key-for-unit-tests-only",
    NEWSLETTER_SEGMENT_ID: "segment-1",
    NEWSLETTER_TOPICS: {
      experience: "topic-experience",
      "role-homework-central-migration": "topic-migration",
      "role-baker-hill-intern": "topic-baker",
      "role-emr-client-project": "topic-emr",
      "role-iu-homework-central-tutor": "topic-tutor",
    },
  };
  const response = await worker.fetch(new Request("https://newsletter.example/api/newsletter/experience", {
    method: "POST",
    headers: { Authorization: "Bearer test-send-token", "Content-Type": "application/json" },
    body: JSON.stringify({ events }),
  }), env);
  assert.equal(response.status, 200, JSON.stringify(await response.clone().json()));
  assert.ok(calls.some((call) => call.route === "POST /broadcasts"), "a broadcast was created");
});

test("a figures change maps to a figures event the Worker accepts", () => {
  const [event] = toWorkerEvents([{ id: "experience:abc:figures:figures", kind: "figures", figures: [{ value: "5", label: "years" }] }]);
  assert.deepEqual(event.figures, [{ label: "years", to: "5" }]);
  assert.equal(event.href, "https://bailey-forbes.com/home/#experience");
});
