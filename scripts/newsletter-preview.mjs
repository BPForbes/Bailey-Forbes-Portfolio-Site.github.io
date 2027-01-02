#!/usr/bin/env node
/**
 * Check a newsletter file and see what it becomes, without sending anything.
 *
 *   node scripts/newsletter-preview.mjs <newsletter.html|.md|.txt> [--repo <checkout>] [--out <folder>]
 *   node scripts/newsletter-preview.mjs --to-html <file> [--repo <checkout>]
 *
 * The first form prints the subject and the plain-text copy, or the reason the file cannot
 * be sent (exit 1). With --out it also draws the formulas and diagrams and writes
 * email.html and index.html, the newsletter's page; serve this repository's root and open
 * the folder to see the page with its styles. Code is read from the checkout's last commit,
 * by default the one the file is in.
 *
 * The second form prints any Markdown, text, LaTeX or source file as the standard's HTML,
 * to paste into newsletter.html.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";

import { fileBody } from "../newsletter-worker/email/file.mjs";
import { PROJECT_SOURCES } from "./project-sources.mjs";
import { NewsletterProblem, localReader } from "./lib/newsletter-code.mjs";
import { readPiece } from "./lib/newsletter-doc.mjs";
import { NEWSLETTER_FILES, checkNewsletter, emailFile } from "./lib/newsletter-file.mjs";
import { drawPictures, openBrowser, placeholderPictures } from "./lib/newsletter-pictures.mjs";
import { drawings, pageHtml, sourceHtml } from "./lib/newsletter-render.mjs";
import { SITE_ORIGIN, articleHtml } from "./lib/release-articles.mjs";

const USAGE = "use newsletter-preview.mjs <newsletter.html|.md|.txt> [--repo <checkout>] [--out <folder>], or --to-html <file>";

/** @param {string[]} argv */
function parseArgs(argv) {
  const args = { file: "", repo: "", out: "", toHtml: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--repo") args.repo = String(argv[++index] ?? "");
    else if (arg === "--out") args.out = String(argv[++index] ?? "");
    else if (arg === "--to-html") args.toHtml = true;
    else if (arg.startsWith("--") || args.file) throw new NewsletterProblem(USAGE);
    else args.file = arg;
  }
  if (!args.file) throw new NewsletterProblem(USAGE);
  return args;
}

/** @param {string} dir @param {string[]} args */
function git(dir, ...args) {
  try {
    return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const source = readFileSync(args.file, "utf8");
  const top = resolve(args.repo || git(dirname(resolve(args.file)), "rev-parse", "--show-toplevel") || dirname(args.file));
  const repo = /[:/]([^/:]+\/[^/]+?)(?:\.git)?\/?$/.exec(git(top, "remote", "get-url", "origin"))?.[1] ?? "BPForbes/Example";
  const reader = localReader(top, repo);
  if (args.toHtml) {
    const inside = relative(top, resolve(args.file));
    process.stdout.write(`${sourceHtml(await readPiece(inside.startsWith("..") ? basename(args.file) : inside, source, reader))}\n`);
    return;
  }
  const name = basename(args.file);
  if (!NEWSLETTER_FILES.includes(name)) throw new NewsletterProblem(`name the file one of ${NEWSLETTER_FILES.join(", ")}`);
  const { doc, problem } = await checkNewsletter(name, source, reader);
  if (!doc) throw new NewsletterProblem(problem ?? "it cannot be read");

  const project = Object.entries(PROJECT_SOURCES).find(([, item]) => item.repo.toLowerCase() === repo.toLowerCase())?.[0] ?? "devops-team";
  let pictures = placeholderPictures(doc);
  if (args.out) {
    mkdirSync(args.out, { recursive: true });
    if (drawings(doc).size) {
      const { browser, reason } = await openBrowser();
      if (!browser) throw new Error(`No browser to draw the formulas and diagrams (${reason}). Set CHROMIUM to one.`);
      pictures = await drawPictures(doc, { browser, dir: args.out }).finally(() => browser.close());
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  const path = `/projects/${project}/releases/${today}/`;
  const email = fileBody(emailFile(doc, { pictures, page: `${SITE_ORIGIN}${path}` }), { article: `${SITE_ORIGIN}${path}` });
  process.stdout.write(`Subject: ${email.subject}\nHTML: ${Buffer.byteLength(email.html)} bytes\n\n${email.text}\n`);
  if (!args.out) return;
  const release = { project, slug: today, date: today, path, events: [{ id: "file:preview", title: doc.subject, href: "", source: `https://github.com/${repo}` }] };
  writeFileSync(join(args.out, "email.html"), email.html.replaceAll(`"${SITE_ORIGIN}${path}"`, '"index.html"').replaceAll(`${SITE_ORIGIN}${path}#`, "index.html#").replaceAll(`${SITE_ORIGIN}${path}`, ""));
  writeFileSync(join(args.out, "index.html"), articleHtml(/** @type {any} */ (release), undefined, { ...pageHtml(doc, { pictures }), subject: doc.subject }));
  process.stdout.write(`\nWrote ${join(args.out, "email.html")} and ${join(args.out, "index.html")}\n`);
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
});
