#!/usr/bin/env node
/**
 * The parts every page shares, from one source: the <head>, the site header and
 * the site footer.
 *
 * They are in the HTML of every page rather than filled in by script, so they are
 * there at first paint and with scripting off. That makes ten copies, and this file
 * is what keeps them the same: change a part here, then run
 *
 *   npm run pages                              rewrite the pages in place
 *   node tools/page-shell.mjs --check          list the pages that differ, exit 1
 *   node tools/page-shell.mjs --root <dir>     the same for another copy of the site
 *
 * A page keeps what is its own: the title, the description or robots tag, the body's
 * data-page, everything in <main>, and any other tag it has in its <head>.
 *
 * The release articles use the same three functions (scripts/lib/release-articles.mjs).
 * Titles and descriptions are HTML by the time they get here, so nothing below escapes
 * them: a caller that has plain text escapes it first, once.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Every page that carries the shell. `exact` is true where the page is the very place
 * its menu link goes to: the projects index is, a project's page only sits below it.
 * `expect` is the id of the part the first frame waits for (see head()).
 */
export const PAGES = Object.freeze([
  { file: "home/index.html", exact: true, expect: "overview" },
  { file: "projects/index.html", exact: true, expect: "page-top" },
  { file: "projects/devops-team/index.html", exact: false, expect: "page-top" },
  { file: "projects/emr/index.html", exact: false, expect: "page-top" },
  { file: "projects/flinstone/index.html", exact: false, expect: "page-top" },
  { file: "projects/homework-central/index.html", exact: false, expect: "page-top" },
  { file: "projects/keyquorum/index.html", exact: false, expect: "page-top" },
  { file: "projects/mitm-lab/index.html", exact: false, expect: "page-top" },
  { file: "projects/qpu/index.html", exact: false, expect: "page-top" },
  { file: "404.html", exact: false, expect: "page-top" },
]);

/** Does what applyPrefs() in src/display.ts does; if the two disagree, a page flashes on load. */
const DISPLAY_SCRIPT = `  <script>
    /* Display preferences (src/display.ts) applied before first paint, so a
       saved theme never flashes. An absent attribute means "follow the OS". */
    (function () {
      try {
        var r = document.documentElement; r.classList.add("js");
        var p = JSON.parse(localStorage.getItem("bf-display") || "{}");
        if (p.theme === "dark" || p.theme === "light") r.setAttribute("data-theme", p.theme);
        if (p.contrast === "standard" || p.contrast === "high") r.setAttribute("data-contrast", p.contrast);
        if (p.motion === "full" || p.motion === "reduced") r.setAttribute("data-motion", p.motion);
        if (p.text === "large") r.setAttribute("data-text", "large");
      } catch (e) {}
    })();
  </script>`;

/**
 * Fetch a page of this site a moment before its link is followed. Files stay out: a
 * pointer passing over the résumé, or the video on the MiTM page, is not a download.
 * Prefetch only, never prerender: a page run unseen would start its lab and its clocks
 * with nobody there.
 */
const SPECULATION_RULES = {
  prefetch: [{
    where: { and: [{ href_matches: "/*" }, { not: { href_matches: ["/*.pdf", "/*.mp4"] } }] },
    eagerness: "moderate",
  }],
};

const ORIGIN = "https://bailey-forbes.com";

/** What a link to any page of this site is shown with (tools/share-picture.mjs makes it). */
export const SHARE_PICTURE = Object.freeze({
  src: "/images/share.jpg",
  width: 1200,
  height: 630,
  alt: "Bailey Forbes, a security professional with experience in software development, smiling in a navy suit",
});

/** The address of a page's file, or undefined for the 404 page, which has none of its own. @param {string} file */
export const pathOf = (file) => (/(?:^|\/)index\.html$/.test(file) ? `/${file.slice(0, -"index.html".length)}` : undefined);

/**
 * The page's one address for a search engine, and what a message or a feed shows with a
 * link to it (ogp.me; X reads the same tags once it is told which card to use).
 *
 * @param {{ title: string, description?: string, path: string }} page
 */
function sharing({ title, description, path }) {
  /** @type {[string, string | number | undefined][]} */
  const tags = [
    ["og:title", title.replaceAll('"', "&quot;")],
    ["og:description", description],
    ["og:type", "website"],
    ["og:url", `${ORIGIN}${path}`],
    ["og:image", `${ORIGIN}${SHARE_PICTURE.src}`],
    ["og:image:width", SHARE_PICTURE.width],
    ["og:image:height", SHARE_PICTURE.height],
    ["og:image:alt", SHARE_PICTURE.alt],
  ];
  return [
    `  <link rel="canonical" href="${ORIGIN}${path}" />`,
    ...tags.filter(([, content]) => content).map(([property, content]) => `  <meta property="${property}" content="${content}" />`),
    `  <meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n");
}

/**
 * The inside of <head>, in the order it is written in.
 *
 * @param {{ title: string, description?: string, robots?: string, path?: string, expect?: string }} page
 *   `robots` is the tag's content ("noindex"); `path` is the page's address on this site;
 *   `expect` is an id on the page.
 */
export function head({ title, description, robots, path, expect }) {
  return [
    `  <meta charset="UTF-8" />`,
    `  <meta name="viewport" content="width=device-width, initial-scale=1.0" />`,
    `  <meta name="color-scheme" content="light dark" />`,
    `  <title>${title}</title>`,
    description && `  <meta name="description" content="${description}" />`,
    robots && `  <meta name="robots" content="${robots}" />`,
    path && sharing({ title, description, path }),
    `  <link rel="icon" href="/favicon.svg" type="image/svg+xml" />`,
    `  <link rel="preload" href="/fonts/archivo-latin.woff2" as="font" type="font/woff2" crossorigin />`,
    `  <link rel="preload" href="/fonts/archivo-wide-latin.woff2" as="font" type="font/woff2" crossorigin />`,
    `  <link rel="stylesheet" href="/css/styles.css" />`,
    DISPLAY_SCRIPT,
    // The moves between pages: a small script with a source of its own, only loaded here.
    // It is a classic script on purpose. It has to be listening before the first frame,
    // and a module or a deferred script can come after it.
    `  <script src="/js/page-motion.js"></script>`,
    // Hold the first frame until this part has arrived, so no page is shown half drawn. On
    // a page without the id, the browser holds the frame until the whole page has come.
    expect && `  <link rel="expect" href="#${expect}" blocking="render" />`,
    `  <script type="speculationrules">${JSON.stringify(SPECULATION_RULES)}</script>`,
  ].filter(Boolean).join("\n");
}

/** Font Awesome's icons (tools/icons.json). Bars and xmark are both in the Menu button, so it can fade between them. */
const BARS = '<svg class="icon" viewBox="0 0 448 512" aria-hidden="true" focusable="false"><path d="M0 96C0 78.3 14.3 64 32 64l384 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L32 128C14.3 128 0 113.7 0 96zM0 256c0-17.7 14.3-32 32-32l384 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L32 288c-17.7 0-32-14.3-32-32zM448 416c0 17.7-14.3 32-32 32L32 448c-17.7 0-32-14.3-32-32s14.3-32 32-32l384 0c17.7 0 32 14.3 32 32z"/></svg>';
const XMARK = '<svg class="icon" viewBox="0 0 384 512" aria-hidden="true" focusable="false"><path d="M342.6 150.6c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L192 210.7 86.6 105.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L146.7 256 41.4 361.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L192 301.3 297.4 406.6c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3L237.3 256 342.6 150.6z"/></svg>';
const MOON = '<svg class="icon" viewBox="0 0 384 512" aria-hidden="true" focusable="false"><path d="M223.5 32C100 32 0 132.3 0 256S100 480 223.5 480c60.6 0 115.5-24.2 155.8-63.4c5-4.9 6.3-12.5 3.1-18.7s-10.1-9.7-17-8.5c-9.8 1.7-19.8 2.6-30.1 2.6c-96.9 0-175.5-78.8-175.5-176c0-65.8 36-123.1 89.3-153.3c6.1-3.5 9.2-10.5 7.7-17.3s-7.3-11.9-14.3-12.5c-6.3-.5-12.6-.8-19-.8z"/></svg>';
const SUN = '<svg class="icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path d="M361.5 1.2c5 2.1 8.6 6.6 9.6 11.9L391 121l107.9 19.8c5.3 1 9.8 4.6 11.9 9.6s1.5 10.7-1.6 15.2L446.9 256l62.3 90.3c3.1 4.5 3.7 10.2 1.6 15.2s-6.6 8.6-11.9 9.6L391 391 371.1 498.9c-1 5.3-4.6 9.8-9.6 11.9s-10.7 1.5-15.2-1.6L256 446.9l-90.3 62.3c-4.5 3.1-10.2 3.7-15.2 1.6s-8.6-6.6-9.6-11.9L121 391 13.1 371.1c-5.3-1-9.8-4.6-11.9-9.6s-1.5-10.7 1.6-15.2L65.1 256 2.8 165.7c-3.1-4.5-3.7-10.2-1.6-15.2s6.6-8.6 11.9-9.6L121 121 140.9 13.1c1-5.3 4.6-9.8 9.6-11.9s10.7-1.5 15.2 1.6L256 65.1 346.3 2.8c4.5-3.1 10.2-3.7 15.2-1.6zM160 256a96 96 0 1 1 192 0 96 96 0 1 1 -192 0zm224 0a128 128 0 1 0 -256 0 128 128 0 1 0 256 0z"/></svg>';
const SLIDERS = '<svg class="icon" viewBox="0 0 512 512" aria-hidden="true" focusable="false"><path d="M0 416c0 17.7 14.3 32 32 32l54.7 0c12.3 28.3 40.5 48 73.3 48s61-19.7 73.3-48L480 448c17.7 0 32-14.3 32-32s-14.3-32-32-32l-246.7 0c-12.3-28.3-40.5-48-73.3-48s-61 19.7-73.3 48L32 384c-17.7 0-32 14.3-32 32zm128 0a32 32 0 1 1 64 0 32 32 0 1 1 -64 0zM320 256a32 32 0 1 1 64 0 32 32 0 1 1 -64 0zm32-80c-32.8 0-61 19.7-73.3 48L32 224c-17.7 0-32 14.3-32 32s14.3 32 32 32l246.7 0c12.3 28.3 40.5 48 73.3 48s61-19.7 73.3-48l54.7 0c17.7 0 32-14.3 32-32s-14.3-32-32-32l-54.7 0c-12.3-28.3-40.5-48-73.3-48zM192 128a32 32 0 1 1 0-64 32 32 0 1 1 0 64zm73.3-64C253 35.7 224.8 16 192 16s-61 19.7-73.3 48L32 64C14.3 64 0 78.3 0 96s14.3 32 32 32l86.7 0c12.3 28.3 40.5 48 73.3 48s61-19.7 73.3-48L480 128c17.7 0 32-14.3 32-32s-14.3-32-32-32L265.3 64z"/></svg>';

const NAV = [
  { name: "home", href: "/home/", text: "Home" },
  { name: "projects", href: "/projects/", text: "Projects" },
  { name: "experience", href: "/home/#experience", text: "Experience" },
  { name: "about", href: "/home/#about", text: "About" },
  { name: "contact", href: "/home/#contact", text: "Contact" },
];

/**
 * The site header. The link named `page` says where the visitor is: "page" when it goes
 * to this very page, "true" when this page only sits below it, as a project does under
 * Projects. Any other name marks no link.
 *
 * @param {string} page  The body's data-page.
 * @param {{ exact?: boolean }} [options]
 */
export function header(page, { exact = false } = {}) {
  const links = NAV.map(({ name, href, text }) => {
    const item = name === "home" ? '<li class="nav-home">' : "<li>";
    const current = name === page ? ` aria-current="${exact ? "page" : "true"}"` : "";
    return `            ${item}<a data-nav="${name}" href="${href}"${current}>${text}</a></li>`;
  }).join("\n");
  return `  <header class="site-header" data-site-header>
    <a class="skip-link" href="#main">Skip to content</a>
    <div class="nav-wrap">
      <a class="brand" href="/home/">Bailey Forbes</a>
      <div class="nav-tools">
        <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="nav-sheet">
          <span class="nav-toggle-icon" aria-hidden="true">${BARS}${XMARK}</span>
          <span class="nav-toggle-menu">Menu</span><span class="nav-toggle-map">Star map</span>
        </button>
        <nav aria-label="Primary">
          <ul class="nav-links" id="site-nav">
${links}
          </ul>
        </nav>
        <div class="display" data-display>
          <button class="theme-toggle" type="button" data-theme-toggle aria-label="Switch between light and dark" title="Light or dark">
            ${MOON}${SUN}
          </button>
          <button class="display-toggle" type="button" aria-expanded="false" aria-controls="display-panel" aria-label="Display settings">
            ${SLIDERS}
            <span class="display-toggle-label" aria-hidden="true">Display</span>
          </button>
        </div>
      </div>
    </div>
  </header>`;
}

/**
 * The site footer. src/site.ts brings the year and the two dates up to date where it runs.
 * Its id is the end of the page: src/page-motion.ts waits for it when a visitor comes back.
 */
export function footer() {
  return `  <footer class="site-footer" id="page-end" data-site-footer>
    <div class="wrap footer-grid">
      <p>
        © <span data-site-year>2026</span> Bailey P Forbes.<span data-site-published hidden> Last published <time></time>.</span>
        Most project timelines are compiled from public git history on
        <a href="https://github.com/BPForbes">github.com/BPForbes</a>,
        <time data-metadata-synced datetime="2026-12-24">24 Dec 2026</time>.
      </p>
      <ul class="footer-links">
        <li><a href="mailto:baileyforbes@rocketmail.com">Email Bailey</a></li>
        <li><a href="https://www.linkedin.com/in/bailey-preston-forbes">LinkedIn</a></li>
        <li><a href="https://github.com/BPForbes">GitHub</a></li>
        <li><a href="/bailey-forbes-resume.pdf" download="Bailey-Forbes-Resume.pdf">Résumé</a></li>
      </ul>
    </div>
  </footer>`;
}

const TITLE = /<title>([\s\S]*?)<\/title>/;
/** @param {string} name */
const metaTag = (name) => new RegExp(`<meta\\s+name="${name}"\\s+content="([^"]*)"\\s*/?>`);

/**
 * Every tag head() writes, and the font links the pages had before it. applyShell()
 * takes these out of a page's head and writes them again; what is left is the page's own.
 * A tag that changes in head() has to match here in its old form too, or the old one stays.
 */
const SHARED_TAGS = new RegExp(`[ \\t]*(?:${[
  /<meta\s+(?:charset|name="(?:viewport|color-scheme|description|robots|twitter:card)"\s+content)="[^"]*"\s*\/?>/,
  /<meta property="og:[^>]*>/,
  TITLE,
  /<link rel="(?:icon|expect|canonical)"[^>]*>/,
  /<link rel="preload" href="\/fonts\/[^>]*>/,
  /<link rel="stylesheet" href="\/css\/styles\.css[^>]*>/,
  /<link [^>]*\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/,
  /<script>\s*\/\* Display preferences [\s\S]*?<\/script>/,
  /<script src="\/js\/page-motion\.js[^>]*><\/script>/,
  /<script type="speculationrules">[\s\S]*?<\/script>/,
].map((tag) => tag.source).join("|")})[ \\t]*\\n?`, "g");

/**
 * `html` with its one match of `pattern` rewritten. A page with none, or with two, stops
 * the run: writing it anyway would leave a page without its header and say nothing.
 *
 * @param {string} html @param {RegExp} pattern @param {string} what
 * @param {(match: RegExpMatchArray) => string} write
 */
function rewrite(html, pattern, what, write) {
  const matches = [...html.matchAll(pattern)];
  if (matches.length !== 1) throw new Error(`expected one ${what}, found ${matches.length}`);
  const [match] = matches;
  return html.slice(0, match.index) + write(match) + html.slice(match.index + match[0].length);
}

/**
 * A whole page with its <head>, site header and site footer written again, whether they
 * are the old empty ones or this file's own. Applying it twice changes nothing.
 *
 * @param {string} html
 * @param {{ path?: string, expect?: string, exact?: boolean }} [options]  `path` as in head(), the others as in PAGES.
 */
export function applyShell(html, { path, expect, exact = false } = {}) {
  // A checkout on Windows can have CRLF line ends; a page keeps the kind it came with.
  const crlf = html.includes("\r\n");
  let page = crlf ? html.replaceAll("\r\n", "\n") : html;

  page = rewrite(page, /<head>\n?([\s\S]*?)<\/head>/g, "<head>", ([, inner]) => {
    const title = TITLE.exec(inner)?.[1];
    if (!title) throw new Error("the page has no <title>");
    const shared = head({
      title,
      description: metaTag("description").exec(inner)?.[1],
      robots: metaTag("robots").exec(inner)?.[1],
      path,
      expect,
    });
    const own = inner.replace(SHARED_TAGS, "").replace(/^\s*\n/, "").trimEnd();
    return `<head>\n${shared}\n${own ? `${own}\n` : ""}</head>`;
  });

  const name = /<body\b[^>]*\bdata-page="([^"]*)"/.exec(page)?.[1] ?? "";
  page = rewrite(page, /[ \t]*<header\b[^>]*\bdata-site-header\b[^>]*>[\s\S]*?<\/header>/g, "site header", () => header(name, { exact }));
  page = rewrite(page, /[ \t]*<footer\b[^>]*\bdata-site-footer\b[^>]*>[\s\S]*?<\/footer>/g, "site footer", () => footer());
  // The ruled grid the old design drew behind the page.
  page = page.replace(/[ \t]*<div class="site-ground"[^>]*>\s*<\/div>\n?/g, "");
  return crlf ? page.replaceAll("\n", "\r\n") : page;
}

/** The pages under `root` that differ from this file, each with the HTML it should have. @param {string} [root] */
export function outdated(root = ROOT) {
  const pages = [];
  for (const { file, exact, expect } of PAGES) {
    const path = resolve(root, file);
    const html = readFileSync(path, "utf8");
    try {
      const next = applyShell(html, { path: pathOf(file), exact, expect });
      if (next !== html) pages.push({ file, path, next });
    } catch (error) {
      throw new Error(`${file}: ${error.message}`);
    }
  }
  return pages;
}

/** @param {string[]} argv */
function main(argv) {
  let check = false;
  let root = ROOT;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--check") check = true;
    else if (arg === "--root") {
      // An empty value would mean the current folder: the real pages, when an unset
      // shell variable was meant to name a copy.
      if (!argv[index + 1]) throw new Error("--root needs a folder");
      root = resolve(argv[++index]);
    } else throw new Error(`Unknown argument: ${arg}`);
  }

  // Every page is worked out before the first is written, so an error leaves them all alone.
  const pages = outdated(root);
  for (const { file, path, next } of pages) {
    if (!check) writeFileSync(path, next);
    console.log(`- ${file}`);
  }
  if (pages.length === 0) console.log(`All ${PAGES.length} pages are up to date.`);
  else if (!check) console.log(`${pages.length} of ${PAGES.length} pages rewritten.`);
  else {
    console.log(`${pages.length} of ${PAGES.length} pages differ from tools/page-shell.mjs. Run: npm run pages`);
    process.exitCode = 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
