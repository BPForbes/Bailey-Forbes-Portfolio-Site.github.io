/**
 * One newsletter document (newsletter-doc.mjs) as an email, as a page on the site, and as
 * plain text.
 *
 * The email has its styles inline and its formulas and diagrams as pictures, since mail
 * apps read nothing else alike. The page has classes, formulas set by KaTeX, and previews
 * that src/newsletter-peek.ts opens; without that script its links still go to the code on
 * GitHub and to the definitions at its end. Both come from the same tree, so they always
 * say the same thing.
 */

import { createHash } from "node:crypto";

import katex from "katex";

import { CODE_LIGHT, FONTS, LIGHT, RADIUS } from "../../newsletter-worker/email/tokens.mjs";
import { button } from "../../newsletter-worker/email/parts.mjs";
import { highlight } from "./newsletter-code.mjs";
import { plain } from "./newsletter-doc.mjs";

/**
 * @typedef {{ file: string, width: number, height: number }} Drawn
 * @typedef {{ light: Drawn, dark: Drawn, svg?: { light: Drawn, dark: Drawn }, drop?: number }} Picture
 *   `drop` is how far a formula hangs below the line, in px.
 * @typedef {Record<string, Picture>} Pictures  Keyed by pictureKey().
 */

/** @param {unknown} value */
const escape = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
/** Resend fills in {{{NAME}}}; code that holds three braces must not read as one. @param {unknown} value */
const escapeEmail = (value) => escape(value).replace(/\{/g, "&#123;");

/** The name of the picture a formula or diagram is drawn to. @param {any} node */
export const pictureKey = (node) => `${node.tagName.slice(3)}-${createHash("sha256").update(JSON.stringify([node.properties.tex ?? node.properties.source, node.properties.display ?? false])).digest("hex").slice(0, 12)}`;

/** Every formula and diagram, once each. @param {{ heading: any[], children: any[] }} doc */
export function drawings(doc) {
  const found = new Map();
  const visit = (/** @type {any} */ node) => {
    if (node.tagName === "nl-math" || node.tagName === "nl-diagram") found.set(pictureKey(node), node);
    node.children?.forEach(visit);
  };
  visit({ children: [...doc.heading, ...doc.children] });
  return found;
}

/** @param {any} node */
const diffLabel = ({ label, since }) => (label ? `${label}, changed since ${since}` : "");
const SIGNS = /** @type {const} */ ({ added: "+", removed: "-", same: " " });

/* ------------------------------------------------------------------ email -- */

const bodyType = `font-family:${FONTS.body};font-size:16px;line-height:1.6;color:${LIGHT.text}`;
const codeType = `font-family:${FONTS.mono};font-size:14px;line-height:1.5;color:${LIGHT.text}`;
const TABLE = 'role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
/** @param {number} size @param {number} top */
const headingType = (size, top) => `margin:${top}px 0 12px;font-family:${FONTS.display};font-size:${size}px;line-height:1.25;font-weight:600;color:${LIGHT.text}`;
const linkType = `text-decoration:underline;color:${LIGHT.action}`;
const cell = `padding:8px 12px 8px 0;border-bottom:1px solid ${LIGHT.hairline};${bodyType};text-align:left;vertical-align:top`;

/** Tags that only need their class and style. @type {Record<string, [string, string]>} */
const EMAIL = {
  h2: ["tx", headingType(21, 32)],
  h3: ["tx", headingType(17, 24)],
  p: ["tx", `margin:0 0 16px;${bodyType}`],
  ul: ["tx", `margin:0 0 16px;padding:0 0 0 22px;${bodyType}`],
  ol: ["tx", `margin:0 0 16px;padding:0 0 0 22px;${bodyType}`],
  li: ["tx", `margin:0 0 8px;color:${LIGHT.text}`],
  blockquote: ["bd-hair", `margin:0 0 16px;padding:0 0 0 16px;border-left:2px solid ${LIGHT.hairline}`],
  table: ["tx", "width:100%;margin:0 0 16px;border-collapse:collapse"],
  th: ["tx bd-hair", `${cell};font-weight:600`],
  td: ["tx bd-hair", cell],
  strong: ["", "font-weight:600"],
  code: ["tx", `font-family:${FONTS.mono};font-size:15px;color:${LIGHT.text}`],
};

/** @param {import("./newsletter-code.mjs").Token[]} tokens */
const emailTokens = (tokens) => tokens.map(({ text, kind }) => {
  const words = escapeEmail(text);
  return kind ? `<span class="tk-${kind}" style="color:${CODE_LIGHT[/** @type {keyof typeof CODE_LIGHT} */ (kind)]}">${words}</span>` : words;
}).join("");

/** @param {string} label @param {string} href */
const emailCodeLabel = (label, href) => (label ? `<p class="tx-muted" style="margin:0 0 6px;font-family:${FONTS.body};font-size:14px;line-height:1.5;color:${LIGHT.muted}"><a class="tx-action" href="${escape(href)}" style="${linkType}">${escapeEmail(label)}</a></p>` : "");
/** @param {string} rows */
const emailCodeBox = (rows) => `<table ${TABLE} class="bg-code" bgcolor="${CODE_LIGHT.surface}" style="margin:0 0 20px;background-color:${CODE_LIGHT.surface};border-radius:${RADIUS}">${rows}</table>`;
const PRE = `margin:0;${codeType};white-space:pre-wrap;word-break:break-word;overflow-wrap:anywhere`;

/** @param {any} node */
function emailDiff({ lines, label, href, since, language }) {
  const rows = lines.map((/** @type {any} */ line) => {
    const [name, colour] = line.kind === "same" ? ["bg-code", CODE_LIGHT.surface] : [`bg-${line.kind}`, CODE_LIGHT[/** @type {"added"|"removed"} */ (line.kind)]];
    return `<tr><td class="${name}" bgcolor="${colour}" style="padding:1px 16px;background-color:${colour}"><pre class="tx" style="${PRE}">${SIGNS[/** @type {keyof typeof SIGNS} */ (line.kind)]} ${emailTokens(highlight(line.text, language)[0])}</pre></td></tr>`;
  }).join("");
  const edge = '<tr><td height="10" style="height:10px;font-size:1px;line-height:10px">&nbsp;</td></tr>';
  return `${emailCodeLabel(diffLabel({ label, since }), href)}${emailCodeBox(edge + rows + edge)}`;
}

/** A light and a dark picture; only the one for the reader's theme shows. @param {Picture} picture @param {string} alt @param {string} base @param {string} css @param {number} [limit] */
function emailPicture(picture, alt, base, css, limit = Infinity) {
  return /** @type {const} */ (["light", "dark"]).map((theme) => {
    const { file, width, height } = picture[theme];
    const shown = Math.min(width, limit);
    const hidden = theme === "dark" ? "display:none;max-height:0;overflow:hidden;mso-hide:all" : "display:inline-block";
    return `<img class="pic-${theme}" src="${escape(base + file)}" width="${shown}" height="${Math.round((height * shown) / width)}" alt="${escapeEmail(alt)}" style="${hidden};max-width:100%;height:auto;border:0;${css}">`;
  }).join("");
}

/**
 * The email's content, for the shared frame (newsletter-worker/email/file.mjs) to hold.
 *
 * @param {{ heading: any[], children: any[] }} doc
 * @param {{ pictures: Pictures, page: string }} options  `page` is the newsletter's own address, ending in "/".
 */
export function emailHtml(doc, { pictures, page }) {
  const render = (/** @type {any} */ node) => {
    if (node.type === "text") return escapeEmail(node.value);
    const { tagName, properties } = node;
    const inner = () => node.children.map(render).join("");
    switch (tagName) {
      case "br": return "<br>";
      case "hr": return `<hr class="bd-hair" style="margin:28px 0;border:0;border-top:1px solid ${LIGHT.hairline}">`;
      case "nl-lead": return `<p class="tx" style="margin:0 0 20px;${bodyType.replace("16px", "18px")}">${inner()}</p>`;
      case "a": return `<a class="tx-action" href="${escape(properties.href)}" style="${linkType}">${inner()}</a>`;
      case "nl-peek": return `<a class="tx-action" href="${escape(properties.href)}" style="${linkType}">${inner()}</a>`;
      case "nl-define": return `<a class="tx" href="${escape(page)}#${properties.id}" style="color:${LIGHT.text};text-decoration:underline;text-decoration-style:dotted">${inner()}</a>`;
      case "nl-button": return `<div style="margin:24px 0 20px">${button(plain(node), properties.href)}</div>`;
      case "nl-note": return `<table ${TABLE} style="margin:0 0 20px"><tr><td class="bg-code" bgcolor="${CODE_LIGHT.surface}" style="padding:16px 16px 1px;background-color:${CODE_LIGHT.surface};border-radius:${RADIUS}">${inner()}</td></tr></table>`;
      case "nl-figure": return `<img src="${escape(properties.src)}" alt="${escapeEmail(properties.alt)}" style="display:block;max-width:100%;height:auto;margin:0 0 ${properties.caption ? 8 : 20}px;border:0;border-radius:${RADIUS}">${properties.caption ? `<p class="tx-muted" style="margin:0 0 20px;font-family:${FONTS.body};font-size:14px;line-height:1.5;color:${LIGHT.muted}">${escapeEmail(properties.caption)}</p>` : ""}`;
      case "nl-code": return `${emailCodeLabel(properties.label, properties.href)}${emailCodeBox(`<tr><td style="padding:12px 16px"><pre class="tx" style="${PRE}">${highlight(properties.code, properties.language).map(emailTokens).join("\n")}</pre></td></tr>`)}`;
      case "nl-diff": return emailDiff(properties);
      case "nl-math": {
        const picture = pictures[pictureKey(node)];
        return properties.display
          ? `<div style="margin:0 0 20px">${emailPicture(picture, properties.tex, page, "vertical-align:top", 552)}</div>`
          : emailPicture(picture, properties.tex, page, `vertical-align:-${picture.drop ?? 0}px`);
      }
      case "nl-diagram": return `<div style="margin:0 0 20px">${emailPicture(pictures[pictureKey(node)], [properties.title, properties.description].filter(Boolean).join(". "), page, "vertical-align:top", 552)}</div>`;
      default: {
        const [name, css] = EMAIL[tagName] ?? ["", ""];
        return `<${tagName}${name ? ` class="${name}"` : ""}${css ? ` style="${css}"` : ""}${properties.start ? ` start="${properties.start}"` : ""}>${inner()}</${tagName}>`;
      }
    }
  };
  return `<h1 class="tx lead-title" style="${headingType(28, 0)}">${doc.heading.map(render).join("")}</h1>${doc.children.map(render).join("")}`;
}

/* ------------------------------------------------------------------- page -- */

/** @param {import("./newsletter-code.mjs").Token[]} tokens */
const pageTokens = (tokens) => tokens.map(({ text, kind }) => (kind ? `<span class="tk-${kind}">${escape(text)}</span>` : escape(text))).join("");
/** @param {string} code @param {string} language */
const pageCode = (code, language) => `<pre tabindex="0"><code>${highlight(code, language).map(pageTokens).join("\n")}</code></pre>`;

/** @param {any} node */
function pageDiff({ lines, label, href, since, language }) {
  // The sign is text, not only a colour, so a copy of the lines and a screen reader have it too.
  const rows = lines.map((/** @type {any} */ line) => `<span class="code-line" data-change="${line.kind}">${SIGNS[/** @type {keyof typeof SIGNS} */ (line.kind)]} ${pageTokens(highlight(line.text, language)[0])}\n</span>`).join("");
  return `<figure class="code-block">${label ? `<figcaption><a href="${escape(href)}">${escape(diffLabel({ label, since }))}</a></figcaption>` : ""}<pre tabindex="0"><code>${rows}</code></pre></figure>`;
}

/** @param {Picture} picture @param {string} alt */
const pageDiagram = (picture, alt) => `<div class="drawing" tabindex="0" role="group" aria-label="Diagram">${/** @type {const} */ (["light", "dark"]).map((theme) => {
  const { file, width, height } = (picture.svg ?? picture)[theme];
  return `<img class="only-${theme}" src="${escape(file)}" alt="${escape(alt)}" width="${width}" height="${height}" loading="lazy" />`;
}).join("")}</div>`;

/**
 * The page's content: the article itself, and the previews and definitions after it.
 *
 * @param {{ heading: any[], children: any[] }} doc
 * @param {{ pictures: Pictures }} options
 * @returns {{ heading: string, body: string, after: string, math: boolean }}
 */
export function pageHtml(doc, { pictures }) {
  /** @type {string[]} */
  const previews = [];
  /** @type {string[]} */
  const definitions = [];
  let math = false;
  const render = (/** @type {any} */ node) => {
    if (node.type === "text") return escape(node.value);
    const { tagName, properties } = node;
    const inner = () => node.children.map(render).join("");
    switch (tagName) {
      case "br": case "hr": return `<${tagName} />`;
      case "a": return `<a href="${escape(properties.href)}">${inner()}</a>`;
      case "nl-lead": return `<p class="lead">${inner()}</p>`;
      case "nl-peek": {
        const id = `peek-${previews.length + 1}`;
        previews.push(`<div class="peek-panel" id="${id}" popover="manual" role="group" aria-label="${escape(properties.label)}"><p class="peek-title">${escape(properties.label)}</p>${pageCode(properties.code, properties.language)}<p><a href="${escape(properties.href)}">Open on GitHub</a></p></div>`);
        return `<a class="peek" href="${escape(properties.href)}" data-peek="${id}">${inner()}</a>`;
      }
      case "nl-define": {
        const id = `peek-${previews.length + 1}`;
        previews.push(`<div class="peek-panel peek-term" id="${id}" popover="manual" role="group" aria-label="Definition"><p>${escape(properties.text)}</p></div>`);
        definitions.push(`<dt id="${properties.id}">${escape(plain(node))}</dt><dd>${escape(properties.text)}</dd>`);
        return `<a class="peek term" href="#${properties.id}" data-peek="${id}">${inner()}</a>`;
      }
      case "nl-button": return `<p><a class="btn btn-primary" href="${escape(properties.href)}">${inner()}</a></p>`;
      case "nl-note": return `<div class="callout">${inner()}</div>`;
      case "nl-figure": return `<figure class="shot"><img src="${escape(properties.src)}" alt="${escape(properties.alt)}" loading="lazy" />${properties.caption ? `<figcaption>${escape(properties.caption)}</figcaption>` : ""}</figure>`;
      case "nl-code": return `<figure class="code-block"${properties.command ? " data-copy" : ""}>${properties.label ? `<figcaption><a href="${escape(properties.href)}">${escape(properties.label)}</a></figcaption>` : ""}${pageCode(properties.code, properties.language)}</figure>`;
      case "nl-diff": return pageDiff(properties);
      case "nl-math":
        math = true;
        return properties.display
          ? `<div class="formula" tabindex="0" role="group" aria-label="Formula">${katex.renderToString(properties.tex, { displayMode: true, strict: "ignore" })}</div>`
          : katex.renderToString(properties.tex, { strict: "ignore" });
      case "nl-diagram": return pageDiagram(pictures[pictureKey(node)], [properties.title, properties.description].filter(Boolean).join(". "));
      case "table": return `<div class="table-scroll" tabindex="0" role="group" aria-label="Table"><table>${inner()}</table></div>`;
      default: return `<${tagName}${properties.start ? ` start="${properties.start}"` : ""}>${inner()}</${tagName}>`;
    }
  };
  const heading = doc.heading.map(render).join("");
  const body = doc.children.map(render).join("\n");
  const list = definitions.length ? `<section class="prose" aria-labelledby="definitions-title"><h2 id="definitions-title">Definitions</h2><dl class="definitions">${definitions.join("")}</dl></section>\n` : "";
  return { heading, body, after: `${list}${previews.join("\n")}`, math };
}

/* ------------------------------------------------------------- plain text -- */

/** The copy for readers who turn HTML off. @param {{ heading: any[], children: any[] }} doc */
export function textBody(doc) {
  const indent = (/** @type {string} */ value) => value.split("\n").map((line) => `    ${line}`).join("\n");
  const words = (/** @type {any} */ node) => {
    if (node.type === "text") return node.value.replace(/\s+/g, " ");
    const inner = node.children.map(words).join("");
    if (node.tagName === "br") return "\n";
    if (node.tagName === "nl-math") return node.properties.tex;
    if (node.tagName === "nl-define") return `${inner} (${node.properties.text})`;
    if (node.tagName === "a" || node.tagName === "nl-peek") return inner === node.properties.href ? inner : `${inner} (${node.properties.href})`;
    return inner;
  };
  const block = (/** @type {any} */ node) => {
    const { tagName, properties } = node;
    switch (tagName) {
      case "nl-code": return `${properties.label ? `${properties.label}: ${properties.href}\n` : ""}${indent(properties.code)}`;
      case "nl-diff": return `${properties.label ? `${diffLabel(properties)}: ${properties.href}\n` : ""}${indent(properties.lines.map((/** @type {any} */ line) => `${SIGNS[/** @type {keyof typeof SIGNS} */ (line.kind)]} ${line.text}`).join("\n"))}`;
      case "nl-math": return indent(properties.tex);
      case "nl-diagram": return `Diagram: ${[properties.title, properties.description].filter(Boolean).join(". ")}`;
      case "nl-figure": return `Picture: ${properties.alt}`;
      case "nl-button": return `${words({ ...node, tagName: "span" })}: ${properties.href}`;
      case "ul": case "ol": return node.children.map((/** @type {any} */ item, /** @type {number} */ index) => `${tagName === "ul" ? "-" : `${(properties.start ?? 1) + index}.`} ${blocks(item.children).replace(/\n+/g, "\n  ")}`).join("\n");
      case "table": return node.children.flatMap((/** @type {any} */ part) => part.children).map((/** @type {any} */ row) => row.children.map((/** @type {any} */ one) => words(one).trim()).join(" | ")).join("\n");
      case "nl-note": case "blockquote": return blocks(node.children);
      case "hr": return "---";
      default: return words(node).trim();
    }
  };
  const INLINE = /^(a|strong|em|del|code|br|nl-peek|nl-define)$/;
  const blocks = (/** @type {any[]} */ nodes) => {
    /** @type {string[]} */
    const out = [];
    let run = "";
    for (const node of nodes) {
      if (node.type === "text" || INLINE.test(node.tagName) || (node.tagName === "nl-math" && !node.properties.display)) { run += words(node); continue; }
      if (run.trim()) out.push(run.trim());
      run = "";
      out.push(block(node));
    }
    if (run.trim()) out.push(run.trim());
    return out.join("\n\n");
  };
  // Resend would read three braces as one of its placeholders.
  return `${words({ children: doc.heading, tagName: "h1" })}\n\n${blocks(doc.children)}`.replace(/\{\{\{/g, "{ { {");
}

/* ----------------------------------------------------- standard HTML source -- */

/** The document as the HTML an author would write: what `--to-html` prints. @param {any[]} nodes */
export function sourceHtml(nodes) {
  const render = (/** @type {any} */ node) => {
    if (node.type === "text") return escape(node.value);
    const { tagName, properties } = node;
    const inner = node.children.map(render).join("");
    const lines = () => /#(L\d+(?:-L\d+)?)$/.exec(properties.href ?? "")?.[1];
    const path = () => decodeURIComponent(/\/blob\/[^/]+\/([^#]*)/.exec(properties.href ?? "")?.[1] ?? "");
    switch (tagName) {
      case "br": case "hr": return `<${tagName}>`;
      case "nl-lead": return `<p>${inner}</p>`;
      case "a": return `<a href="${escape(properties.href)}">${inner}</a>`;
      case "nl-peek": return `<a data-code="${escape(path())}#${lines()}">${inner}</a>`;
      case "nl-define": return `<a data-define="${escape(properties.text)}">${inner}</a>`;
      case "nl-button": return `<p><a class="button" href="${escape(properties.href)}">${inner}</a></p>`;
      case "nl-note": return `<div class="note">${inner}</div>`;
      case "nl-figure": return `<figure><img src="${escape(properties.src)}" alt="${escape(properties.alt)}">${properties.caption ? `<figcaption>${escape(properties.caption)}</figcaption>` : ""}</figure>`;
      case "nl-code": return properties.label ? `<div data-include="${escape(path())}${lines() ? `#${lines()}` : ""}"></div>` : `<pre data-lang="${escape(properties.language)}">${escape(properties.code)}</pre>`;
      case "nl-diff": return properties.label
        ? `<div data-include="${escape(properties.label.replace(/, lines? (\d+)(?: to (\d+))?$/, (/** @type {string} */ _m, /** @type {string} */ from, /** @type {string} */ to) => `#L${from}${to ? `-L${to}` : ""}`))}" data-from="${escape(properties.since)}"></div>`
        : `<pre data-lang="diff">${escape(properties.lines.map((/** @type {any} */ line) => `${SIGNS[/** @type {keyof typeof SIGNS} */ (line.kind)]}${line.text}`).join("\n"))}</pre>`;
      case "nl-math": return properties.display ? `<div data-math>${escape(properties.tex)}</div>` : `<span data-math>${escape(properties.tex)}</span>`;
      case "nl-diagram": return `<pre data-lang="mermaid">\n${escape(properties.source)}</pre>`;
      default: return `<${tagName}${properties.start ? ` start="${properties.start}"` : ""}>${inner}</${tagName}>`;
    }
  };
  return nodes.map(render).filter((html) => html.trim()).join("\n");
}
