import assert from "node:assert/strict";
import { test } from "node:test";

import { fileBody } from "../newsletter-worker/email/file.mjs";
import { contentHash, emailFromFile, htmlToText, newsletterFileEvent, pickNewsletterFile } from "../scripts/lib/newsletter-file.mjs";
import { EVENT_ID, acceptableEvents } from "../scripts/lib/newsletter.mjs";

const page = (body, head = "<title>Release &amp; news</title>") => `<!doctype html><html><head>${head}</head><body>${body}</body></html>`;
const problemOf = (name, source) => emailFromFile(name, source).problem;

test("a repository holds one newsletter file at its root", () => {
  assert.deepEqual(pickNewsletterFile(["README.md", "newsletter.md"]), { name: "newsletter.md" });
  assert.deepEqual(pickNewsletterFile(["README.md"]), {});
  assert.match(pickNewsletterFile(["newsletter.md", "newsletter.html"]).problem, /one newsletter file, not newsletter\.html and newsletter\.md/);
});

test("an HTML file is kept as written, with its title as the subject", () => {
  const source = page('<style>p{color:red}</style><p>Hello <a href="https://example.com/a">there</a></p>');
  assert.deepEqual(emailFromFile("newsletter.html", source), {
    file: { subject: "Release & news", html: source, text: "Hello there (https://example.com/a)", design: false },
  });
  assert.match(problemOf("newsletter.html", page("<p>Hi</p>", "")), /<title>/);
});

test("Markdown and plain text go in the design, escaped, with their first line as the subject", () => {
  const markdown = emailFromFile("newsletter.md", "# It **ships**\n\nSee [notes](https://example.com).\n\n- [x] done\n\n<script>x</script>").file;
  assert.equal(markdown.subject, "It ships");
  assert.equal(markdown.design, true);
  assert.match(markdown.html, /<a class="tx-action" [^>]*href="https:\/\/example\.com">notes<\/a>/);
  assert.match(markdown.html, /☑ done/);
  assert.ok(!markdown.html.includes("<script"), "raw HTML in Markdown is shown as text");
  assert.match(emailFromFile("newsletter.md", "# a\n\n![Chart](https://example.com/a.png)").file.html, /^<h1[\s\S]*<img [^>]*src="https:\/\/example\.com\/a\.png" alt="Chart"/);
  const text = emailFromFile("newsletter.txt", "It ships\r\n\r\n1 < 2, see https://example.com/a.\r\nBye").file;
  assert.equal(text.subject, "It ships");
  assert.match(text.html, /1 &lt; 2, see <a [^>]*>https:\/\/example\.com\/a<\/a>\.\nBye/);
  assert.match(problemOf("newsletter.md", "No heading"), /# heading/);
  assert.match(problemOf("newsletter.txt", " \n"), /empty/);
});

test("what email cannot carry is refused, with the reason", () => {
  const cases = [
    ["<script>1</script>", /<script> tag/],
    ["<form></form>", /<form> tag/],
    ['<link rel="stylesheet" href="https://x.y/a.css">', /<link> tag/],
    ['<p onclick="x()">a</p>', /script attribute \(onclick\)/],
    ['<img alt="a > b" src="after.png">', /picture must start with https/],
    ['<a href="java&#115;cript:x()">a</a>', /link must start with/],
    ["<a href=http://x.y>a</a>", /link must start with/],
    ["<style>@import url(https://x.y)</style><p>a</p>", /@import/],
    ["<p style=\"background:url('a.png')\">a</p>", /CSS url\(\)/],
    ["<p>{{{FIRST_NAME}}}</p>", /placeholder \{\{\{FIRST_NAME\}\}\}/],
    [`<p>${"a".repeat(90001)}</p>`, /90 KB/],
  ];
  for (const [body, reason] of cases) assert.match(problemOf("newsletter.html", page(body)) ?? "accepted", reason, body.slice(0, 60));
  assert.match(problemOf("newsletter.md", "# a\n\n![x](images/a.png)"), /picture must start with https/);
});

test("every email carries one unsubscribe link and the postal address", () => {
  const address = "1 Main St\nTown";
  const unsubscribes = (html) => html.match(/href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/g)?.length;
  const raw = fileBody(emailFromFile("newsletter.html", page("<p>Hi</p>")).file, { address });
  assert.equal(unsubscribes(raw.html), 1);
  assert.match(raw.html, /Town<\/p><\/td><\/tr><\/table><\/body>/, "the footer is the last thing in the body");
  const own = '<a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Stop</a>';
  assert.equal(unsubscribes(fileBody(emailFromFile("newsletter.html", page(own + "<p>Hi</p>")).file).html), 1);
  assert.equal(unsubscribes(fileBody(emailFromFile("newsletter.html", page(`<!--${own}--><p>Hi</p>`)).file).html), 2, "a commented-out link does not count");
  const designed = fileBody(emailFromFile("newsletter.md", "# Hi\n\nText").file, { address });
  assert.equal(unsubscribes(designed.html), 1);
  for (const email of [raw, designed]) assert.match(email.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}\n1 Main St\nTown$/);
  assert.ok(!designed.html.replace("{{{RESEND_UNSUBSCRIBE_URL}}}", "").includes("{{{"), "every other placeholder is filled");
});

test("a file is announced once per version", () => {
  const options = { projectId: "devops-team", repo: "BPForbes/Devops-Multi-Agent-Team-Skill", branch: "main", name: "newsletter.md", source: "# One\n\nText", today: "2027-01-02" };
  const { event, hash } = newsletterFileEvent({ ...options, seen: undefined });
  assert.match(event.id, EVENT_ID);
  assert.equal(event.href, "https://github.com/BPForbes/Devops-Multi-Agent-Team-Skill/blob/main/newsletter.md");
  assert.equal(acceptableEvents([event]).length, 1);
  assert.deepEqual(newsletterFileEvent({ ...options, seen: hash }), { hash });
  assert.notEqual(newsletterFileEvent({ ...options, source: "# Two\n\nText", seen: hash }).event.id, event.id);
  assert.equal(newsletterFileEvent({ ...options, source: "no heading", seen: hash }).event, undefined);
  assert.equal(hash, contentHash(options.source));
});

test("htmlToText keeps words, links and picture descriptions", () => {
  assert.equal(htmlToText('<head><title>x</title></head><h1>A</h1><ul><li>b</li><li>c</li></ul><img src="https://x.y/p.png" alt="A chart">'), "A\n\n- b\n- c\nA chart");
});
