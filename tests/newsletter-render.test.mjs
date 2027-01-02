import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { CODE_DARK, CODE_LIGHT } from "../newsletter-worker/email/tokens.mjs";
import { highlight, languageOf, localReader, parseReference } from "../scripts/lib/newsletter-code.mjs";
import { readNewsletter, readPiece } from "../scripts/lib/newsletter-doc.mjs";
import { drawPictures, openBrowser, placeholderPictures } from "../scripts/lib/newsletter-pictures.mjs";
import { emailHtml, pageHtml, sourceHtml, textBody } from "../scripts/lib/newsletter-render.mjs";
import { place } from "../modules/newsletter-peek.js";

const COMMIT = "a".repeat(40);
const BASE = "b".repeat(40);
const PAGE = "https://bailey-forbes.com/projects/qpu/releases/2.0.0/";
const AFTER = "// settings\nexport const settings = {\n  timeout: 30,\n};\nexport default settings;\n";
const FILES = {
  "src/example.ts": AFTER,
  "docs/notes.md": "# Notes\n\nSee [the code](../src/example.ts#L2).\n\n- a\n",
  "docs/nested.md": "[!include](notes.md)\n",
  "math.tex": "x^2 + 1",
  "long.c": "int a;\n".repeat(70),
};
const reader = {
  repo: "BPForbes/Example",
  commit: COMMIT,
  read: async (path, ref) => (ref === BASE ? { "src/example.ts": AFTER.replace("30", "10") }[path] : FILES[path]),
  resolve: async (ref) => (ref === "v1.0.0" ? BASE : undefined),
};
const starter = (name) => readFileSync(new URL(`../docs/agents/newsletter-starter/${name}`, import.meta.url), "utf8");
const md = (body) => readNewsletter("newsletter.md", `# Title\n\n${body}`, reader);
const html = (body, head = "<title>Title</title>") => readNewsletter("newsletter.html", `<!doctype html><html><head>${head}</head><body>${body}</body></html>`, reader);
const both = (doc) => {
  const pictures = placeholderPictures(doc);
  return { email: emailHtml(doc, { pictures, page: PAGE }), page: pageHtml(doc, { pictures }), text: textBody(doc) };
};
/** The tree without whitespace between blocks, to compare two ways of writing it. */
const shape = (nodes) => nodes.filter((node) => node.type !== "text" || node.value.trim()).map((node) => (node.type === "text" ? node.value.replace(/\s+/g, " ") : [node.tagName, node.properties, shape(node.children)]));

test("both starter files convert, to the same newsletter", async () => {
  const [markdown, page] = [await readNewsletter("newsletter.md", starter("newsletter.md"), reader), await readNewsletter("newsletter.html", starter("newsletter.html"), reader)];
  assert.equal(markdown.subject, page.subject);
  assert.deepEqual(shape(markdown.children), shape(page.children));
  const kinds = new Set(JSON.stringify(markdown).match(/nl-\w+/g));
  assert.deepEqual([...kinds].sort(), ["nl-button", "nl-code", "nl-define", "nl-diagram", "nl-diff", "nl-lead", "nl-math", "nl-note", "nl-peek"]);
});

test("--to-html writes HTML that reads back as the same newsletter", async () => {
  const doc = await readNewsletter("newsletter.md", starter("newsletter.md"), reader);
  const again = await readNewsletter("newsletter.html", `<title>x</title>${sourceHtml(doc.children)}`, reader);
  assert.deepEqual(shape(again.children), shape(doc.children));
  assert.equal(sourceHtml(await readPiece("a.py", "print(1 < 2)\n")), '<pre data-lang="python">print(1 &lt; 2)</pre>');
});

test("code links go to the lines at the newsletter's commit, with a preview only on the page", async () => {
  const { email, page, text } = both(await md("See [it](src/example.ts#L2-L4) and [the file](/src/example.ts)."));
  const url = `https://github.com/BPForbes/Example/blob/${COMMIT}/src/example.ts`;
  assert.ok(email.includes(`href="${url}#L2-L4"`) && email.includes(`href="${url}"`));
  assert.ok(!/popover|data-peek|class="peek/.test(email));
  assert.match(page.body, /<a class="peek" href="[^"]+#L2-L4" data-peek="peek-1">it<\/a>/);
  assert.match(page.after, /id="peek-1" popover="manual"[\s\S]*timeout[\s\S]*Open on GitHub/);
  assert.ok(text.includes(`it (${url}#L2-L4)`));
});

test("a definition is a preview and a list on the page, and a link to that list in the email", async () => {
  const { email, page, text } = both(await md('A [heap](#more "Memory & more") and a [stack](#more "A pile").'));
  assert.ok(email.includes(`href="${PAGE}#def-1"`) && email.includes(`href="${PAGE}#def-2"`));
  assert.match(page.after, /<dt id="def-1">heap<\/dt><dd>Memory &amp; more<\/dd><dt id="def-2">stack/);
  assert.ok(text.includes("heap (Memory & more)"));
});

test("a change shows its lines with signs, and links GitHub's comparison", async () => {
  const { email, page, text } = both(await md('[!diff](src/example.ts#L2-L4 "v1.0.0")'));
  assert.ok(email.includes(`/compare/${BASE}...${COMMIT}#diff-`));
  assert.match(text, /\{\n {4}- {3}timeout: 10,\n {4}\+ {3}timeout: 30,\n/);
  assert.equal(page.body.match(/data-change="added"/g).length, 1);
  assert.equal(email.match(/class="bg-removed"/g).length, 1);
});

test("a comparison agrees with git", async () => {
  const dir = mkdtempSync(join(tmpdir(), "newsletter-"));
  try {
    const git = (...args) => execFileSync("git", ["-C", dir, "-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" });
    git("init", "-q");
    writeFileSync(join(dir, "a.c"), "one\ntwo\nthree\nfour\n");
    git("add", "."); git("commit", "-qm", "1"); git("tag", "v1");
    writeFileSync(join(dir, "a.c"), "one\n2\nthree\nextra\nfour\n");
    git("commit", "-qam", "2");
    const doc = await readNewsletter("newsletter.md", '# T\n\n[!diff](a.c "v1")', localReader(dir, "o/r"));
    const ours = doc.children[0].properties.lines.map(({ kind, text }) => `${{ same: " ", added: "+", removed: "-" }[kind]}${text}`);
    assert.deepEqual(ours, git("diff", "v1", "HEAD", "--", "a.c").trimEnd().split("\n").slice(5));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("included files are converted where they stand, and their paths start at their own folder", async () => {
  const doc = await md("[!include](docs/notes.md)\n\n[!include](math.tex)\n\n[!code](src/example.ts)");
  const { page } = both(doc);
  assert.match(page.body, /<h2>Notes<\/h2>[\s\S]*blob\/a{40}\/src\/example\.ts#L2"/);
  assert.match(page.body, /class="formula"[\s\S]*<figure class="code-block"><figcaption>/);
  await assert.rejects(md("[!include](docs/nested.md)"), /included by a file that is itself included/);
});

test("formulas are pictures in the email, KaTeX on the page, LaTeX in the text", async () => {
  const { email, page, text } = both(await md("It is $a < b$, for $5 and $10.\n\n$$\nx^2\n$$"));
  assert.match(email, /<img class="pic-light" src="https:\/\/bailey-forbes\.com\/projects\/qpu\/releases\/2\.0\.0\/math-[0-9a-f]{12}-light\.png"[^>]*alt="a &lt; b"/);
  assert.equal(email.match(/pic-dark/g).length, 2);
  assert.ok(page.math && page.body.includes("<math") && page.body.includes("$5 and $10"));
  assert.ok(text.includes("It is a < b, for $5 and $10.") && text.includes("    x^2"));
});

test("only commands get a Copy button, and words keep their colours and their escapes", async () => {
  const { email, page } = both(await md('```bash\necho "<hi>"\n```\n\n```c\nint a; // {{{x}}}\n```'));
  assert.equal(page.body.match(/data-copy/g).length, 1);
  assert.match(email, new RegExp(`class="tk-string" style="color:${CODE_LIGHT.string}">&quot;&lt;hi&gt;&quot;`));
  assert.ok(!email.includes("{{"), "code cannot be read as one of Resend's placeholders");
});

test("what breaks the standard is refused, with the line and what to do", async () => {
  const cases = [
    [html("<p>a</p>", "<title>T</title><style>p{}</style>"), /line 1: <style>.*the standard sets every style/],
    [html('<p style="color:red">a</p>'), /<p> has style=/],
    [html('<table bgcolor="red"><tr><td>a</td></tr></table>'), /bgcolor=/],
    [html('<p class="big">a</p>'), /class=/],
    [html("<font>a</font>"), /<font>.*sets the font/],
    [html("<script>1</script>"), /<script>.*no mail app runs scripts/],
    [html('<p onclick="x()">a</p>'), /onclick=/],
    [html("<h1>a</h1><h1>b</h1>"), /one main heading/],
    [html("<h4>a</h4>"), /use <h2> or <h3>/],
    [html("<p>a</p>", ""), /<title>/],
    [html('<a href="java&#115;cript:x()">a</a>'), /a link must start with/],
    [md("[a](http://x.y)"), /a link must start with/],
    [md("text\n\n<b>x</b>"), /line 5: HTML inside Markdown/],
    [md("![](https://x.y/a.png)"), /alt text/],
    [md("![a](a.png)"), /picture must start with https/],
    [md("[a](missing.c#L1)"), /missing\.c is not in the repository/],
    [md("[a](../../etc/passwd#L1)"), /not a file in this repository/],
    [md("[a](src/example.ts#L4-L99)"), /has 5 lines, so line 99/],
    [md("[a](src/example.ts#top)"), /#L10/],
    [md("[!code](long.c)"), /70 lines; show 40/],
    [md('[!diff](src/example.ts "v9")'), /"v9" is not a tag/],
    [md('[!diff](src/example.ts#L5 "v1.0.0")'), /did not change/],
    [md("[!diff](src/example.ts)"), /needs the earlier version/],
    [md("$\\frac{1}$"), /LaTeX .* does not work/],
    [md("```mermaid\nflowchart TB\n  a --> b\n```"), /accTitle/],
    [md('```mermaid\nflowchart TB\n  accTitle: x\n  click a "https://x.y"\n```'), /may not set its own style, configuration or links/],
    [md("[a](#more)"), /no definition/],
    [readNewsletter("newsletter.md", "No heading", reader), /# heading/],
    [readNewsletter("newsletter.txt", " \n", reader), /empty/],
    [readNewsletter("newsletter.md", "# a\n\n[b](c.ts#L1)"), /use --repo/],
  ];
  for (const [given, reason] of cases) await assert.rejects(given, reason);
});

test("languages are found by file name, and an unknown one is plain", () => {
  assert.deepEqual(["a.rs", "Makefile", "boot.asm", "x.cs", "Dockerfile", "flake.nix", "link.ld", "main.tf"].map(languageOf), ["rust", "makefile", "x86asm", "csharp", "dockerfile", "nix", "plaintext", "plaintext"]);
  assert.deepEqual(highlight("/* a\nb */", "c"), [[{ text: "/* a", kind: "comment" }], [{ text: "b */", kind: "comment" }]]);
  assert.deepEqual(parseReference("../src/a%20b.c#L3", "docs"), { path: "src/a b.c", from: 3, to: 3 });
});

test("the page and the email use the same code colours", () => {
  const css = readFileSync(new URL("../css/styles.css", import.meta.url), "utf8");
  for (const [name, light] of Object.entries(CODE_LIGHT)) {
    const role = name === "surface" ? "--surface-band" : `--code-${name}`;
    assert.ok(css.includes(`${role}: ${light};`), role);
    assert.ok(css.includes(`${role}: light-dark(${light}, ${CODE_DARK[name]});`), `${role} in dark`);
  }
});

test("a preview stays on the screen and never covers all of it", () => {
  const phone = { width: 390, height: 800 };
  const link = { left: 300, top: 700, bottom: 720 };
  const box = place(link, { width: 370, height: 900 }, phone);
  assert.ok(box.left >= 8 && box.left + 370 <= 382);
  assert.ok(box.top >= 8 && box.top + box.maxHeight <= link.top && box.maxHeight <= 480);
  assert.equal(place({ left: 10, top: 100, bottom: 120 }, { width: 200, height: 50 }, phone).top, 128);
});

test("formulas and diagrams are drawn light and dark, and a broken diagram is refused", async (t) => {
  const { browser, reason } = await openBrowser();
  if (!browser) return t.skip(`no browser: ${reason}`);
  const dir = mkdtempSync(join(tmpdir(), "newsletter-"));
  try {
    const doc = await readNewsletter("newsletter.md", starter("newsletter.md"), reader);
    const pictures = await drawPictures(doc, { browser, dir });
    assert.equal(Object.keys(pictures).length, 3);
    assert.equal(readdirSync(dir).filter((name) => name.endsWith(".png")).length, 6);
    const svg = readFileSync(join(dir, readdirSync(dir).find((name) => name.endsWith("light.svg"))), "utf8");
    assert.ok(!/<script|<foreignObject|https?:\/\/(?!www\.w3\.org)/i.test(svg));
    const broken = await md("```mermaid\nflowchart TB\n  accTitle: x\n  a --> --> b\n```");
    await assert.rejects(drawPictures(broken, { browser, dir }), /the diagram "x" does not work/);
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
