/**
 * The shared shell (tools/page-shell.mjs): the <head>, site header and site footer
 * that every page carries in its own HTML. The tests hold the tool to what a page
 * needs, and the last two hold the pages to the tool.
 */

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { articleHtml } from "../scripts/lib/release-articles.mjs";
import { PAGES, SHARE_PICTURE, applyShell, footer, head, header, outdated, pathOf } from "../tools/page-shell.mjs";

const REPO = resolve(fileURLToPath(new URL("..", import.meta.url)));
const read = (file) => readFileSync(join(REPO, file), "utf8");

/**
 * A page from before the shell: Google's fonts, a drawn ground, an empty header and
 * footer. Its title and description hold "$&" and "$1", which a careless replace would
 * fill in, and it has two tags of its own.
 */
const OLD_PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>R&amp;D at $&amp; — Bailey Forbes</title>
  <meta name="description" content="A -> B for $1 &amp; &quot;more&quot;." />
  <!-- A note of the page's own. -->
  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;600&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="/css/styles.css" />
  <script>
    /* Display preferences (src/display.ts) applied before first paint. */
    (function () {})();
  </script>
  <meta name="author" content="Bailey Forbes" />
</head>
<body data-page="projects">
  <div class="site-ground" aria-hidden="true"></div>
  <header class="site-header" data-site-header></header>
  <main id="main">
    <header class="page-hero" id="page-top"><h1>R&amp;D</h1></header>
    <svg><title>A drawing</title></svg>
    <footer>Not the site's.</footer>
  </main>
  <footer class="site-footer" data-site-footer></footer>
  <script type="module" src="/js/site.js"></script>
  <script type="module" src="/js/whatif.js"></script>
</body>
</html>
`;

test("applying the shell twice changes nothing", () => {
  for (const { file, exact, expect } of PAGES) {
    const page = { path: pathOf(file), exact, expect };
    const once = applyShell(read(file), page);
    assert.equal(applyShell(once, page), once, file);
  }
  const once = applyShell(OLD_PAGE, { expect: "page-top" });
  assert.notEqual(once, OLD_PAGE);
  assert.equal(applyShell(once, { expect: "page-top" }), once);
  // A checkout on Windows may hand the tool CRLF line ends; they are not a difference.
  const windows = (html) => html.replaceAll("\n", "\r\n");
  assert.equal(applyShell(windows(OLD_PAGE), { expect: "page-top" }), windows(once));
});

test("a page keeps what is its own and loses the old shell", () => {
  const html = applyShell(OLD_PAGE, { expect: "page-top" });
  const [inner] = html.split("</head>");
  assert.ok(inner.includes(head({ title: "R&amp;D at $&amp; — Bailey Forbes", description: "A -> B for $1 &amp; &quot;more&quot;.", expect: "page-top" })));
  assert.ok(inner.endsWith(`  <!-- A note of the page's own. -->\n  <meta name="author" content="Bailey Forbes" />\n`));
  assert.ok(html.includes(`<body data-page="projects">\n${header("projects")}\n  <main id="main">`));
  assert.ok(html.endsWith(`  </main>\n${footer()}\n  <script type="module" src="/js/site.js"></script>\n  <script type="module" src="/js/whatif.js"></script>\n</body>\n</html>\n`));
  const main = (page) => /<main[\s\S]*<\/main>/.exec(page)[0];
  assert.equal(main(html), main(OLD_PAGE));
  assert.ok(!html.includes("site-ground"));

  const noindex = applyShell(OLD_PAGE.replace(/<meta name="description"[^\n]*/, '<meta name="robots" content="noindex" />'));
  assert.match(noindex, /<\/title>\n  <meta name="robots" content="noindex" \/>\n/);
  assert.ok(!noindex.includes('name="description"') && !noindex.includes('rel="expect"'));
  assert.throws(() => applyShell(OLD_PAGE.replace("data-site-header", "")), /expected one site header, found 0/);
});

test("the header has the skip link, one nav labelled Primary and five links", () => {
  const html = header("home", { exact: true });
  assert.equal(/<a\b[^>]*>/.exec(html)[0], '<a class="skip-link" href="#main">', "the skip link comes first");
  const navs = [...html.matchAll(/<nav([^>]*)>([\s\S]*?)<\/nav>/g)];
  assert.deepEqual(navs.map((nav) => nav[1]), [' aria-label="Primary"']);
  assert.deepEqual([...navs[0][2].matchAll(/<a\b[^>]*>([^<]*)<\/a>/g)].map((link) => link[1]), ["Home", "Projects", "Experience", "About", "Contact"]);
});

test("the menu marks this very page, or the section a page sits under", () => {
  const marked = (page, options) => [...header(page, options).matchAll(/data-nav="([^"]*)"[^>]* aria-current="([^"]*)"/g)].map(([, name, value]) => `${name}: ${value}`);
  assert.deepEqual(marked("home", { exact: true }), ["home: page"]);
  assert.deepEqual(marked("projects", { exact: true }), ["projects: page"]);
  assert.deepEqual(marked("projects", { exact: false }), ["projects: true"]);
  assert.deepEqual(marked(""), [], "the 404 page is nowhere in the menu");
});

test("every link in the header and footer goes somewhere", () => {
  const broken = [];
  for (const [, href] of `${header("home")}${footer()}`.matchAll(/href="([^"]*)"/g)) {
    if (/^(?:https:\/\/|mailto:)/.test(href)) continue;
    // The same link stands on pages at three depths, so it starts at the root or is a
    // "#" on whichever page the visitor is on, and then every page must have the id.
    assert.match(href, /^[/#]/);
    const [path, id] = href.split("#");
    const files = path ? [path.slice(1).replace(/\/$/, "/index.html")] : PAGES.map(({ file }) => file);
    for (const file of files) {
      if (!existsSync(join(REPO, file))) broken.push(`${href}: no ${file}`);
      else if (id && !read(file).includes(` id="${id}"`)) broken.push(`${href}: no id="${id}" in ${file}`);
    }
  }
  assert.deepEqual(broken, []);
});

test("no shared part asks Google for a font", () => {
  const parts = [head({ title: "x", description: "x", expect: "page-top" }), header("home"), footer(), applyShell(OLD_PAGE)];
  for (const part of parts) assert.doesNotMatch(part, /fonts\.(?:googleapis|gstatic)\.com/);
});

test("a page has one address, and a link to it shows its name and a picture", () => {
  for (const { file } of PAGES) {
    const [inner] = read(file).split("</head>");
    const tag = (pattern) => [...inner.matchAll(pattern)].map((match) => match[1]);
    const path = pathOf(file);
    if (!path) {
      assert.equal(file, "404.html");
      assert.doesNotMatch(inner, /canonical|og:|twitter:/, "a page that is not there has no address to share");
      continue;
    }
    const address = `https://${read("CNAME").trim()}${path}`;
    assert.deepEqual(tag(/<link rel="canonical" href="([^"]*)"/g), [address], file);
    assert.deepEqual(tag(/<meta property="og:url" content="([^"]*)"/g), [address], file);
    assert.deepEqual(tag(/<meta property="og:title" content="([^"]*)"/g), tag(/<title>([^<]*)<\/title>/g), file);
    assert.deepEqual(tag(/<meta property="og:description" content="([^"]*)"/g), tag(/<meta name="description" content="([^"]*)"/g), file);
  }
  // A title may hold a quotation mark; an attribute may not.
  assert.match(head({ title: 'The "What if" demo', path: "/x/" }), /og:title" content="The &quot;What if&quot; demo"/);

  // The size is said in the page, so the picture has to be that size. A JPEG keeps it in its frame header.
  const jpeg = readFileSync(join(REPO, SHARE_PICTURE.src));
  let at = 2;
  while (jpeg[at + 1] < 0xc0 || jpeg[at + 1] > 0xc3) at += 2 + jpeg.readUInt16BE(at + 2);
  assert.deepEqual([jpeg.readUInt16BE(at + 7), jpeg.readUInt16BE(at + 5)], [SHARE_PICTURE.width, SHARE_PICTURE.height], "run: node tools/share-picture.mjs");
});

test("a page is fetched early, a file never is, and nothing runs unseen", () => {
  const rules = JSON.parse(/<script type="speculationrules">([\s\S]*?)<\/script>/.exec(head({ title: "x" }))[1]);
  assert.deepEqual(Object.keys(rules), ["prefetch"], "no prerender");
  const [{ where, eagerness }] = rules.prefetch;
  assert.equal(eagerness, "moderate");
  const leftOut = where.and[1].not.href_matches.map((pattern) => extname(pattern));
  // What the pages link to that is not a page: the résumé, and the video on the MiTM page.
  const files = PAGES.flatMap(({ file }) => [...applyShell(read(file)).matchAll(/<a\b[^>]*\bhref="(\/[^"?#]*\.\w+)"/g)].map((link) => link[1]))
    .filter((path) => extname(path) !== ".html");
  assert.ok(files.includes("/bailey-forbes-resume.pdf"));
  assert.deepEqual(files.filter((path) => !leftOut.includes(extname(path))), [], "add its type to SPECULATION_RULES");
});

test("a release article uses the same head, header and footer", () => {
  const path = "/projects/qpu/releases/2026-12-04/";
  const html = articleHtml({
    project: "qpu", slug: "2026-12-04", version: 'R&D "$&"', date: "2026-12-04", path,
    events: [{ id: "x", title: "Gates", href: "https://github.com/BPForbes/BPForbes.QPU.github.io/pull/1" }],
  });
  const title = "QPU R&amp;D &quot;$&amp;&quot;";
  assert.ok(html.includes(head({ title: `${title} — Bailey Forbes`, description: `What changed in ${title}, from the project's own pull requests.`, path, expect: "page-top" })), "escaped once");
  assert.ok(html.includes(header("projects", { exact: false })));
  assert.ok(html.includes(footer()));
  assert.match(html, /<header class="page-hero" id="page-top">/);
  assert.equal(applyShell(html, { path, expect: "page-top" }), html);
});

test("the command rewrites the pages in place, and --check only lists them", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "page-shell-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const { file } of PAGES) cpSync(join(REPO, file), join(dir, file));
  const run = (...args) => spawnSync(process.execPath, [join(REPO, "tools/page-shell.mjs"), ...args], { encoding: "utf8" });
  const pages = () => PAGES.map(({ file }) => readFileSync(join(dir, file), "utf8"));

  assert.equal(run("--root", dir).status, 0);
  const written = pages();
  assert.equal(run("--root", dir, "--check").status, 0);
  assert.equal(run("--root", dir).status, 0);
  assert.deepEqual(pages(), written, "the second run changes nothing");

  writeFileSync(join(dir, "404.html"), OLD_PAGE);
  const check = run("--check", "--root", dir);
  assert.equal(check.status, 1);
  assert.deepEqual(check.stdout.match(/^- .*/gm), ["- 404.html"]);
  assert.equal(readFileSync(join(dir, "404.html"), "utf8"), OLD_PAGE, "--check writes nothing");

  // One page the tool cannot write stops the run before any other page is touched.
  writeFileSync(join(dir, "home/index.html"), "<p>Half a page.</p>");
  const failed = run("--root", dir);
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /^home\/index\.html: expected one <head>, found 0/);
  assert.equal(readFileSync(join(dir, "404.html"), "utf8"), OLD_PAGE);
  // `--root "$UNSET"` must not fall back to the pages of the current folder.
  assert.match(run("--check", "--root", "").stderr, /^--root needs a folder/);
});

test("the tool knows every page", () => {
  const projects = readdirSync(join(REPO, "projects")).filter((name) => existsSync(join(REPO, "projects", name, "index.html")));
  const pages = ["404.html", "home/index.html", "projects/index.html", ...projects.map((name) => `projects/${name}/index.html`)];
  assert.deepEqual(PAGES.map(({ file }) => file).sort(), pages.sort(), "a new project's page goes in PAGES");
});

test("every page has the part its first frame waits for", () => {
  // Without it nothing breaks loudly: the browser just shows no frame until the whole
  // page has arrived. The id goes on the hero at the top of the page.
  const missing = PAGES.filter(({ file, expect }) => !read(file).includes(` id="${expect}"`));
  assert.deepEqual(missing.map(({ file, expect }) => `${file} needs id="${expect}"`), []);
});

test("the 10 pages are up to date", () => {
  assert.deepEqual(outdated().map(({ file }) => file), [], "run: npm run pages");
});
