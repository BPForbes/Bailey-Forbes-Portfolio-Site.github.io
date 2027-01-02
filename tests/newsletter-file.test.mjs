import assert from "node:assert/strict";
import { test } from "node:test";

import { fileBody, htmlProblem } from "../newsletter-worker/email/file.mjs";
import { checkNewsletter, contentHash, emailFile, newsletterFileEvent, pickNewsletterFile } from "../scripts/lib/newsletter-file.mjs";
import { EVENT_ID, acceptableEvents, isReady } from "../scripts/lib/newsletter.mjs";

const PAGE = "https://bailey-forbes.com/projects/devops-team/releases/0.4.0/";
const email = async (name, source) => emailFile((await checkNewsletter(name, source)).doc, { pictures: {}, page: PAGE });

test("a repository holds one newsletter file at its root", () => {
  assert.deepEqual(pickNewsletterFile(["README.md", "newsletter.md"]), { name: "newsletter.md" });
  assert.deepEqual(pickNewsletterFile(["README.md"]), {});
  assert.match(pickNewsletterFile(["newsletter.md", "newsletter.html"]).problem, /one newsletter file, not newsletter\.html and newsletter\.md/);
});

test("the subject is the title, the heading or the first line", async () => {
  assert.equal((await email("newsletter.html", "<title>Release &amp; news</title><p>Hi</p>")).subject, "Release & news");
  assert.equal((await email("newsletter.md", "# It **ships**\n\nHi")).subject, "It ships");
  const text = await email("newsletter.txt", "It ships\r\n\r\n1 < 2, see https://example.com/a.\r\nBye");
  assert.equal(text.subject, "It ships");
  assert.match(text.html, /1 &lt; 2, see <a [^>]*href="https:\/\/example\.com\/a"[^>]*>https:\/\/example\.com\/a<\/a>\.<br>Bye/);
});

test("what an email cannot carry is refused again before it is sent", () => {
  const cases = [
    ["<script>1</script>", /<script> tag/],
    ["<form></form>", /<form> tag/],
    ['<p onclick="x()">a</p>', /script attribute \(onclick\)/],
    ['<img alt="a > b" src="after.png">', /picture must start with https/],
    ['<a href="java&#115;cript:x()">a</a>', /link must start with/],
    ["<a href=http://x.y>a</a>", /link must start with/],
    ["<style>@import url(https://x.y)</style><p>a</p>", /@import/],
    ["<p style=\"background:url('a.png')\">a</p>", /CSS url\(\)/],
    ["<p>{{{FIRST_NAME}}}</p>", /placeholder \{\{\{FIRST_NAME\}\}\}/],
    ["<p>{{{FIRST</p>", /placeholder/],
    [`<p>${"a".repeat(90001)}</p>`, /90 KB/],
  ];
  for (const [html, reason] of cases) assert.match(htmlProblem(html) ?? "accepted", reason, html.slice(0, 60));
});

test("a file whose email would be too long is refused", async () => {
  assert.match((await checkNewsletter("newsletter.md", `# a\n\n${"word ".repeat(19000)}`)).problem, /90 KB/);
});

test("every email has one unsubscribe link, the postal address and its page", async () => {
  const sent = fileBody(await email("newsletter.md", "# Hi\n\nText"), { address: "1 Main St\nTown", article: PAGE });
  assert.equal(sent.html.match(/href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/g).length, 1);
  assert.ok(sent.html.includes("1 Main St<br>Town") && sent.html.includes(`href="${PAGE}"`));
  assert.match(sent.text, /^Read on the web: [\s\S]*Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}\n1 Main St\nTown$/);
  assert.ok(!sent.html.replace("{{{RESEND_UNSUBSCRIBE_URL}}}", "").includes("{{{"), "every other placeholder is filled");
});

test("a file is announced once per version, and waits until it is an email", async () => {
  const reader = { repo: "BPForbes/Devops-Multi-Agent-Team-Skill", commit: "c".repeat(40), read: async () => undefined, resolve: async () => undefined };
  const options = { projectId: "devops-team", repo: reader.repo, name: "newsletter.md", source: "# One\n\nText", today: "2027-01-02", reader };
  const { event, hash } = await newsletterFileEvent({ ...options, seen: undefined });
  assert.match(event.id, EVENT_ID);
  assert.equal(event.href, `https://github.com/${reader.repo}/blob/${reader.commit}/newsletter.md`);
  assert.equal(acceptableEvents([event]).length, 1);
  assert.deepEqual(await newsletterFileEvent({ ...options, seen: hash }), { hash });
  assert.notEqual((await newsletterFileEvent({ ...options, source: "# Two\n\nText", seen: hash })).event.id, event.id);
  assert.equal((await newsletterFileEvent({ ...options, source: "no heading", seen: hash })).event, undefined);
  assert.equal(hash, contentHash(options.source));
  assert.equal(isReady(event), false);
  assert.equal(isReady({ ...event, file: emailFile(event.file.doc, { pictures: {}, page: PAGE }) }), true);
  assert.equal(isReady({ ...event, file: { html: "x" }, waiting: true }), false);
  assert.equal(isReady({ id: "promotion:a#1" }), true);
});
