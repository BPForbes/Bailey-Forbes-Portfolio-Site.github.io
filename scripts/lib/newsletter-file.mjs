/**
 * The one newsletter file in a project's repository, turned into an email.
 *
 * A project emails its subscribers by changing one file at the root of its default
 * branch: newsletter.html, newsletter.md or newsletter.txt. It is a whole email. HTML is
 * sent as written; Markdown and plain text go inside the site's email design. The
 * subject is the HTML `<title>`, the Markdown's first `# heading`, or the first line of
 * plain text.
 *
 * Each version is known by a hash of its contents, so a merge that leaves the file alone
 * emails nobody, and the same text put back later is not emailed again.
 *
 * Pure functions only; the network lives in scripts/newsletter-notify.mjs.
 */

import { createHash } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import { SUBJECT_MAX, htmlProblem, validFile } from "../../newsletter-worker/email/file.mjs";
import { FONTS, LIGHT, RADIUS } from "../../newsletter-worker/email/tokens.mjs";

/** The names a newsletter file may have. A repository holds one of them, not several. */
export const NEWSLETTER_FILES = Object.freeze(["newsletter.html", "newsletter.md", "newsletter.txt"]);

/**
 * @typedef {{ subject: string, html: string, text: string, design: boolean }} EmailFile
 */

/** A short, stable name for a file's contents. @param {string} source */
export const contentHash = (source) => createHash("sha256").update(source).digest("hex").slice(0, 16);

/**
 * The newsletter file among a repository's root files.
 *
 * @param {string[]} names
 * @returns {{ name?: string, problem?: string }}
 */
export function pickNewsletterFile(names) {
  const found = NEWSLETTER_FILES.filter((name) => names.includes(name));
  if (found.length > 1) return { problem: `keep one newsletter file, not ${found.join(" and ")}` };
  return found.length === 1 ? { name: found[0] } : {};
}

/** @type {Record<string, string>} */
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", ndash: "–", mdash: "—", hellip: "…", copy: "©", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", zwnj: "" };

/** @param {string} text */
function decode(text) {
  return text.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (match, decimal, hexadecimal, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? match;
    const code = decimal ? Number(decimal) : Number.parseInt(hexadecimal, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
}

/** One clean line for a subject. @param {string} text */
const subjectLine = (text) => text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();

/** A readable plain-text copy of an HTML email, for readers who turn HTML off. @param {string} html */
export function htmlToText(html) {
  return decode(
    html
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/<(head|style|title)\b[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/\s+/g, " ")
      .replace(/<a\b[^>]*?\shref\s*=\s*["']?([^"'\s>]*)["']?[^>]*>(.*?)<\/a>/gi, (_match, href, label) => {
        const words = label.replace(/<[^>]*>/g, "").trim();
        if (href.includes("{{{")) return "";
        return href.startsWith("#") || words === href ? words : `${words} (${href})`;
      })
      .replace(/<img\b[^>]*?\salt\s*=\s*"([^"]*)"[^>]*>/gi, " $1 ")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<(?:br|\/p|\/h[1-6]|\/div|\/tr|\/ul|\/ol|\/table|hr)\b[^>]*>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  ).replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

const bodyType = `font-family:${FONTS.body};font-size:16px;line-height:1.6`;
/** Inline styles as React wants them. @param {string} css @returns {Record<string, string>} */
const style = (css) => Object.fromEntries(css.split(";").filter(Boolean).map((rule) => {
  const at = rule.indexOf(":");
  return [rule.slice(0, at).trim().replace(/-([a-z])/g, (_match, letter) => letter.toUpperCase()), rule.slice(at + 1).trim()];
}));
/** @param {string} tag @param {string} className @param {string} css @param {string[]} [keep] */
const styled = (tag, className, css, keep = []) => (/** @type {any} */ props) =>
  createElement(tag, { className, style: style(css), ...Object.fromEntries(keep.filter((key) => props[key] !== undefined).map((key) => [key, props[key]])) }, ...(tag === "img" || tag === "hr" ? [] : [props.children]));
/** @param {number} size @param {number} top */
const headingCss = (size, top) => `margin:${top}px 0 12px;font-family:${FONTS.display};font-size:${size}px;line-height:1.25;font-weight:600;color:${LIGHT.text}`;
const cellCss = `padding:8px 10px;border:1px solid ${LIGHT.hairline};${bodyType};font-size:15px;color:${LIGHT.text};text-align:left`;

/** Every Markdown element with its styles inline; the classes are the dark palette's (parts.mjs). */
const COMPONENTS = {
  h1: styled("h1", "tx", headingCss(28, 0)),
  h2: styled("h2", "tx", headingCss(21, 28)),
  h3: styled("h3", "tx", headingCss(18, 24)),
  h4: styled("h4", "tx", headingCss(16, 20)),
  p: styled("p", "tx", `margin:0 0 16px;${bodyType};color:${LIGHT.text}`),
  ul: styled("ul", "tx", `margin:0 0 16px;padding:0 0 0 22px;${bodyType};color:${LIGHT.text}`),
  ol: styled("ol", "tx", `margin:0 0 16px;padding:0 0 0 22px;${bodyType};color:${LIGHT.text}`, ["start"]),
  li: styled("li", "tx", `margin:0 0 8px;color:${LIGHT.text}`),
  a: styled("a", "tx-action", `font-weight:600;text-decoration:underline;color:${LIGHT.action}`, ["href"]),
  img: styled("img", "", `display:block;max-width:100%;height:auto;border:0;border-radius:${RADIUS}`, ["src", "alt"]),
  blockquote: styled("blockquote", "bd-hair", `margin:0 0 16px;padding:0 0 0 16px;border-left:3px solid ${LIGHT.hairline}`),
  pre: styled("pre", "tx bd-hair", `margin:0 0 16px;padding:12px;border:1px solid ${LIGHT.hairline};border-radius:${RADIUS};font-family:${FONTS.mono};font-size:13px;line-height:1.5;white-space:pre-wrap;color:${LIGHT.text}`),
  code: styled("code", "tx", `font-family:${FONTS.mono};font-size:14px;color:${LIGHT.text}`),
  hr: styled("hr", "bd-hair", `margin:24px 0;border:0;border-top:1px solid ${LIGHT.hairline}`),
  table: styled("table", "tx", "margin:0 0 16px;border-collapse:collapse"),
  th: styled("th", "tx bd-hair", `${cellCss};font-weight:600`),
  td: styled("td", "tx bd-hair", cellCss),
  // A task list's checkbox is a form control, which email does not allow.
  input: (/** @type {any} */ props) => (props.checked ? "☑" : "☐"),
};

/** @param {string} source */
const markdownHtml = (source) => renderToStaticMarkup(
  // Addresses are kept as written so that the checks can name a bad one.
  createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], components: /** @type {any} */ (COMPONENTS), urlTransform: (/** @type {string} */ url) => url, children: source }),
  // React puts a preload hint for each picture in front; an email has no use for it.
).replace(/^(?:<link rel="preload"[^>]*>)+/, "");

/** Plain text as HTML: the first line a heading, blank lines between paragraphs, addresses as links. @param {string} source */
function plainTextHtml(source) {
  const [first = "", ...rest] = source.trim().split("\n");
  const link = (/** @type {string} */ text) => text.split(/(https:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((part, index) => (index % 2 ? createElement(COMPONENTS.a, { key: index, href: part }, part) : part));
  const paragraphs = rest.join("\n").split(/\n\s*\n/).map((text) => text.trim()).filter(Boolean);
  return renderToStaticMarkup(createElement("div", null,
    createElement(COMPONENTS.h1, null, first.trim()),
    ...paragraphs.map((text, index) => createElement("p", { key: index, className: "tx", style: { ...style(`margin:0 0 16px;${bodyType};color:${LIGHT.text}`), whiteSpace: "pre-line" } }, link(text))),
  ));
}

/** @param {string} name @param {string} source */
function read(name, source) {
  if (name.endsWith(".html")) {
    const title = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(source)?.[1] ?? "";
    return { subject: subjectLine(decode(title)), html: source, text: htmlToText(source), design: false, missing: "it needs a <title>, which becomes the subject" };
  }
  if (name.endsWith(".md")) {
    const html = markdownHtml(source);
    const title = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html)?.[1] ?? "";
    return { subject: subjectLine(decode(title.replace(/<[^>]*>/g, ""))), html, text: source.trim(), design: true, missing: "it needs a # heading, which becomes the subject" };
  }
  return { subject: subjectLine(source.trim().split("\n")[0] ?? ""), html: plainTextHtml(source), text: source.trim(), design: true, missing: "its first line becomes the subject, and it is empty" };
}

/**
 * The email a newsletter file makes, or why it cannot be sent.
 *
 * @param {string} name    One of NEWSLETTER_FILES.
 * @param {string} source  The file's contents.
 * @returns {{ file?: EmailFile, problem?: string }}
 */
export function emailFromFile(name, source) {
  const unix = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!unix.trim()) return { problem: "it is empty" };
  const { missing, ...email } = read(name, unix);
  const problem = htmlProblem(email.html);
  if (problem) return { problem };
  if (!email.subject) return { problem: missing };
  if (email.subject.length > SUBJECT_MAX) return { problem: `its subject is over ${SUBJECT_MAX} characters` };
  const file = validFile(email);
  return file ? { file } : { problem: "it has no readable text, or its text is too long" };
}

/**
 * The newsletter event for a project whose file changed since the last one seen.
 *
 * @param {object} options
 * @param {string} options.projectId
 * @param {string} options.repo     "owner/name"
 * @param {string} options.branch   Its default branch.
 * @param {string} options.name     The file's name.
 * @param {string} options.source   The file's contents.
 * @param {string|undefined} options.seen  contentHash() of the version last announced.
 * @param {string} options.today    YYYY-MM-DD
 * @returns {{ event?: import("./newsletter.mjs").NewsletterEvent, hash: string, problem?: string }}
 */
export function newsletterFileEvent({ projectId, repo, branch, name, source, seen, today }) {
  const hash = contentHash(source);
  if (hash === seen) return { hash };
  const { file, problem } = emailFromFile(name, source);
  if (!file) return { hash, problem };
  return {
    hash,
    event: {
      id: `file:${repo}#${hash}`,
      kind: "marked",
      project: projectId,
      title: file.subject,
      href: `https://github.com/${repo}/blob/${branch}/${name}`,
      date: today,
      file,
    },
  };
}
