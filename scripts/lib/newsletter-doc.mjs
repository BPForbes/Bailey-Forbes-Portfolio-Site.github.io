/**
 * A newsletter file as one checked document, whatever it was written in.
 *
 * Markdown, HTML and plain text all become the same tree: ordinary elements (h2, p, ul,
 * table ...) plus the standard's own blocks, named `nl-*` below. Everything outside the
 * standard (docs/agents/newsletter-design.md) is refused here, with the line and what to
 * use instead, and everything a block needs from the repository is read here, so the
 * renderers (newsletter-render.mjs) need neither the network nor a second check. The tree
 * is plain JSON: an email that has to wait is kept with its tree in
 * data/newsletter-pending.json.
 *
 *   nl-peek     a link to code       { href, label, language, code }
 *   nl-define   a defined term       { text }
 *   nl-code     a code block         { language, code, label?, href?, command? }
 *   nl-diff     what changed         { language, lines, label, href, since }
 *   nl-math     a formula            { tex, display }
 *   nl-diagram  a Mermaid diagram    { source, title, description? }
 *   nl-button   a link as a button   { href }
 *   nl-note     a set-apart remark
 *   nl-figure   a picture            { src, alt, caption? }
 *   nl-lead     the first paragraph
 */

import { posix } from "node:path";

import katex from "katex";
import rehypeParse from "rehype-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { toText } from "hast-util-to-text";

import { NewsletterProblem, codeLabel, codeUrl, knownLanguage, languageOf, parseReference, readCode, readDiff, readText } from "./newsletter-code.mjs";

/**
 * @typedef {import("./newsletter-code.mjs").CodeReader} CodeReader
 * @typedef {{ type: "text", value: string } | { type: "element", tagName: string, properties: Record<string, any>, children: Node[] }} Node
 * @typedef {{ subject: string, children: Node[] }} NewsletterDoc
 * @typedef {{ reader?: CodeReader, base: string, depth: number, line: (node: any) => string, markdown: boolean }} Context
 */

const STANDARD = "see docs/agents/newsletter-design.md";

/** Elements that pass as they are. Any other is refused, unwrapped or made into a block. */
const PLAIN = new Set(["h2", "h3", "p", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "strong", "em", "del", "code", "br", "hr"]);
const UNWRAP = new Set(["body", "main", "article", "section", "header", "div", "span"]);
/** @type {Record<string, string>} */
const SAME = { b: "strong", i: "em", s: "del" };
/** What to write instead of an element the standard has no place for. @type {Record<string, string>} */
const INSTEAD = {
  style: "the standard sets every style, so remove it",
  link: "the standard sets every style, so remove it",
  font: "the standard sets the font, so remove it",
  center: "the standard sets the layout, so remove it",
  script: "no mail app runs scripts, so remove it",
  svg: 'use a picture, or <pre data-lang="mermaid"> for a diagram',
  math: "use <span data-math> or <div data-math> with LaTeX",
  button: '<a class="button" href="..."> makes a button',
  h4: "use <h2> or <h3>", h5: "use <h2> or <h3>", h6: "use <h2> or <h3>",
};
/** @type {Record<string, string[]>} */
const ATTRIBUTES = {
  a: ["href", "className", "dataCode", "dataDefine"],
  img: ["src", "alt"],
  ol: ["start"],
  div: ["className", "dataInclude", "dataFrom", "dataMath"],
  span: ["dataMath"],
  pre: ["dataLang"],
  code: ["className"],
};
const LINK = /^(?:https:\/\/|mailto:)/i;

/** @param {string} tagName @param {Record<string, any>} [properties] @param {Node[]} [children] @returns {Node} */
const element = (tagName, properties = {}, children = []) => ({ type: "element", tagName, properties, children });
/** @param {string} value @returns {Node} */
const text = (value) => ({ type: "text", value });
/** @param {any} node */
const isBlank = (node) => node.type === "text" && !node.value.trim();
/** @param {any} node @returns {string} */
export const plain = (node) => (node.type === "text" ? node.value : node.tagName === "br" ? "\n" : node.tagName === "nl-math" ? node.properties.tex : (node.children ?? []).map(plain).join(""));
/** @param {string} value */
const oneLine = (value) => value.replace(/\s+/g, " ").trim();
/** @param {string} problem @returns {never} */
const refuse = (problem) => { throw new NewsletterProblem(problem); };

/* ---------------------------------------------------------------- blocks -- */

/** @param {string} tex @param {boolean} display @param {string} where */
function mathNode(tex, display, where) {
  const source = tex.trim();
  if (!source) refuse(`${where}a formula is empty`);
  if (source.length > 1000) refuse(`${where}a formula is over 1,000 characters; split it`);
  try {
    katex.renderToString(source, { displayMode: display, throwOnError: true, strict: "ignore" });
  } catch (error) {
    refuse(`${where}the LaTeX "${source.slice(0, 60)}" does not work: ${error instanceof Error ? error.message.replace(/^KaTeX parse error: /, "") : "unknown error"}`);
  }
  return element("nl-math", { tex: source, display });
}

/** @param {string} source @param {string} where */
function diagramNode(source, where) {
  const title = /^\s*accTitle\s*:\s*(.+)$/m.exec(source)?.[1].trim();
  if (!title) refuse(`${where}a diagram needs a line "accTitle: what it shows", which is read out where the picture is not seen`);
  if (/%%\{|^\s*(?:click|style|classDef|linkStyle)\b|^---\s*$/m.test(source)) refuse(`${where}a diagram may not set its own style, configuration or links; ${STANDARD}`);
  if (source.length > 4000) refuse(`${where}a diagram is over 4,000 characters; draw less`);
  const description = (/^\s*accDescr\s*:\s*(.+)$/m.exec(source) ?? /^\s*accDescr\s*\{([^}]*)\}/m.exec(source))?.[1];
  return element("nl-diagram", { source: source.trim(), title, ...(description ? { description: oneLine(description) } : {}) });
}

const COMMANDS = new Set(["bash", "shell", "powershell", "dos"]);

/** @param {string} language @param {string} code @param {string} where */
function fencedNode(language, code, where) {
  const name = language.toLowerCase();
  if (name === "mermaid") return diagramNode(code, where);
  if (name === "math" || name === "latex" || name === "tex") return mathNode(code, true, where);
  const body = code.replace(/^\n+|\s+$/g, "");
  if (!body) refuse(`${where}a code block is empty`);
  if (name === "diff") {
    const lines = body.split("\n").map((line) => ({ kind: line[0] === "+" ? "added" : line[0] === "-" ? "removed" : "same", text: /^[-+ ]/.test(line) ? line.slice(1) : line }));
    return element("nl-diff", { language: "plaintext", lines });
  }
  const known = name ? knownLanguage(name === "sh" || name === "console" ? "bash" : name) : "plaintext";
  return element("nl-code", { language: known, code: body, ...(COMMANDS.has(known) ? { command: true } : {}) });
}

/** @param {Context} context @param {string} where @returns {CodeReader} */
const readerOf = (context, where) => context.reader ?? refuse(`${where}code from the repository needs the repository; use --repo with the preview`);

/** @param {string} value @param {string|undefined} since @param {Context} context @param {string} where @returns {Promise<Node[]>} */
async function includeNodes(value, since, context, where) {
  const reader = readerOf(context, where);
  const ref = parseReference(value, context.base);
  if (since) {
    const { lines, href } = await readDiff(reader, ref, since);
    return [element("nl-diff", { language: languageOf(ref.path), lines, label: codeLabel(ref), href, since })];
  }
  const kind = /\.(md|markdown|html?|txt|tex)$/i.exec(ref.path)?.[1].toLowerCase();
  if (ref.from || !kind) {
    return [element("nl-code", { language: languageOf(ref.path), code: await readCode(reader, ref), label: codeLabel(ref), href: codeUrl(reader, ref) })];
  }
  if (context.depth > 0) refuse(`${ref.path} is included by a file that is itself included; include it from the newsletter`);
  return convert(ref.path, await readText(reader, ref), { reader, depth: context.depth + 1, inside: ref.path });
}

/* ------------------------------------------------------------------ walk -- */

/** @param {any} node */
const classesOf = (node) => /** @type {string[]} */ ([node.properties?.className ?? []].flat());

/** @param {any} node @param {Context} context */
function checkAttributes(node, context) {
  const allowed = ATTRIBUTES[node.tagName] ?? [];
  for (const name of Object.keys(node.properties ?? {})) {
    if (allowed.includes(name) || (context.markdown && name !== "style")) continue;
    const shown = name === "className" ? "class" : /^data[A-Z]/.test(name) ? name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`) : name.toLowerCase();
    const styled = /^(style|class|bgcolor|color|align|valign|width|height|border|face|size|cellpadding|cellspacing)$/i.test(shown);
    refuse(`${context.line(node)}<${node.tagName}> has ${shown}=; ${styled ? "the standard sets every style, so remove it" : `remove it (${STANDARD})`}`);
  }
}

/** @param {any[]} nodes @param {Context} context @returns {Promise<Node[]>} */
async function walkAll(nodes, context) {
  const out = [];
  for (const node of nodes) out.push(...await walk(node, context));
  return out;
}

/** @param {any} node @param {Context} context @returns {Promise<Node[]>} */
async function link(node, context) {
  const where = context.line(node);
  const { href = "", title, dataCode, dataDefine } = node.properties;
  const children = await walkAll(node.children, context);
  if (!children.some((child) => plain(child).trim())) refuse(`${where}a link has no words`);
  const definition = dataDefine ?? (href === "#more" ? title : undefined);
  if (definition !== undefined || href === "#more") {
    const words = oneLine(String(definition ?? ""));
    if (!words) refuse(`${where}"${oneLine(plain({ children }))}" has no definition; write [term](#more "what it means")`);
    if (words.length > 400) refuse(`${where}a definition is over 400 characters`);
    return [element("nl-define", { text: words }, children)];
  }
  if (classesOf(node).includes("button") || (context.markdown && title === "button")) {
    if (!LINK.test(href)) refuse(`${where}a button needs an https:// address`);
    return [element("nl-button", { href }, children)];
  }
  if (classesOf(node).length) refuse(`${where}a link's class can only be "button"`);
  if (dataCode === undefined && LINK.test(href)) return [element("a", { href }, children)];
  if (dataCode === undefined && (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href) || !href || href.startsWith("#"))) {
    refuse(`${where}a link must start with https:// or mailto:, or be a file in this repository (found "${String(href).slice(0, 80)}")`);
  }
  const reader = readerOf(context, where);
  const ref = parseReference(String(dataCode ?? href), context.base);
  if (!ref.from) {
    await readText(reader, ref);
    return [element("a", { href: codeUrl(reader, ref) }, children)];
  }
  return [element("nl-peek", { href: codeUrl(reader, ref), label: codeLabel(ref), language: languageOf(ref.path), code: await readCode(reader, ref) }, children)];
}

/** @param {any} node @param {Context} context */
function figure(node, context) {
  const { src = "", alt, title } = node.properties;
  const where = context.line(node);
  if (!/^https:\/\//i.test(src)) refuse(`${where}a picture must start with https:// (found "${String(src).slice(0, 80)}")`);
  if (!alt?.trim()) refuse(`${where}a picture needs alt text that says what it shows`);
  return element("nl-figure", { src, alt: oneLine(alt), ...(title ? { caption: oneLine(title) } : {}) });
}

/** A Markdown line that is only `[!code](...)`, `[!diff](... "ref")` or `[!include](...)`. @param {any} node */
function directive(node) {
  const only = node.children.filter((/** @type {any} */ child) => !isBlank(child));
  if (only.length !== 1 || only[0].tagName !== "a") return undefined;
  const name = /^!(code|diff|include)$/.exec(plain(only[0]))?.[1];
  return name ? { name, href: decodeURI(only[0].properties.href ?? ""), title: only[0].properties.title } : undefined;
}

/** @param {any} node @param {Context} context @returns {Promise<Node[]>} */
async function paragraph(node, context) {
  const where = context.line(node);
  const found = context.markdown ? directive(node) : undefined;
  if (found) {
    if (found.name === "diff" && !found.title) refuse(`${where}[!diff] needs the earlier version, such as [!diff](${found.href} "v1.0.0")`);
    return includeNodes(found.href, found.name === "diff" ? found.title : undefined, context, where);
  }
  const children = await walkAll(node.children, context);
  const solid = children.filter((child) => !isBlank(child));
  // A picture, button or display formula is a block of its own, not part of a sentence.
  const own = (/** @type {any} */ child) => child.tagName === "nl-figure" || child.tagName === "nl-button" || (child.tagName === "nl-math" && child.properties.display);
  if (solid.length && solid.every(own)) return solid;
  if (solid.some(own)) refuse(`${where}put the ${/** @type {any} */ (solid.find(own)).tagName.slice(3)} on a line of its own`);
  return solid.length ? [element("p", {}, children)] : [];
}

/** @param {any} node @param {Context} context @returns {Promise<Node[]>} */
async function quote(node, context) {
  const first = node.children.find((/** @type {any} */ child) => child.tagName === "p");
  const opening = first?.children[0];
  const marker = context.markdown && opening?.type === "text" ? /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(opening.value) : null;
  if (marker) {
    opening.value = opening.value.slice(marker[0].length);
    if (!opening.value) first.children.shift();
  }
  const children = (await walkAll(node.children, context)).filter((child) => !isBlank(child));
  return [element(marker ? "nl-note" : "blockquote", {}, children)];
}

/** @param {any} node @param {Context} context @returns {Promise<Node[]>} */
async function walk(node, context) {
  if (node.type === "text") return node.value ? [text(node.value)] : [];
  if (node.type === "comment" || node.type === "doctype") return [];
  if (node.type !== "element") return walkAll(node.children ?? [], context);
  const where = context.line(node);
  const { tagName, properties = {} } = node;
  checkAttributes(node, context);
  if (tagName === "a") return link(node, context);
  if (tagName === "p") return paragraph(node, context);
  if (tagName === "img") return [figure(node, context)];
  if (tagName === "blockquote") return quote(node, context);
  if (tagName === "input" && context.markdown) return [text(properties.checked ? "☑" : "☐")];
  if (tagName === "h1") return refuse(`${where}keep one main heading; use h2 for the others`);
  if (context.markdown && /^h[456]$/.test(tagName)) return [element("h3", {}, await walkAll(node.children, context))];
  if (tagName === "figure") {
    const picture = node.children.find((/** @type {any} */ child) => child.tagName === "img");
    const caption = node.children.find((/** @type {any} */ child) => child.tagName === "figcaption");
    if (!picture) return refuse(`${where}a <figure> holds one <img> and a <figcaption>`);
    checkAttributes(picture, context);
    return [figure({ ...picture, properties: { ...picture.properties, title: caption ? plain(caption) : undefined } }, context)];
  }
  if (tagName === "pre") {
    const inner = node.children.find((/** @type {any} */ child) => child.tagName === "code");
    const language = properties.dataLang ?? classesOf(inner ?? {}).find((name) => name.startsWith("language-"))?.slice(9) ?? "";
    return [fencedNode(String(language), toText(node, { whitespace: "pre" }), where)];
  }
  if (tagName === "code" && classesOf(node).includes("math-inline")) return [mathNode(plain(node), false, where)];
  if (properties.dataMath !== undefined) return [mathNode(plain(node), tagName === "div", where)];
  if (properties.dataInclude !== undefined) return includeNodes(String(properties.dataInclude), properties.dataFrom, context, where);
  if (properties.dataFrom !== undefined) return refuse(`${where}data-from goes with data-include`);
  if (tagName === "div" && classesOf(node).length) {
    if (classesOf(node).join(" ") !== "note") return refuse(`${where}a <div>'s class can only be "note"`);
    return [element("nl-note", {}, loose(await walkAll(node.children, context)))];
  }
  if (UNWRAP.has(tagName)) return walkAll(node.children, context);
  const name = SAME[tagName] ?? tagName;
  if (!PLAIN.has(name)) return refuse(`${where}<${tagName}> is not in the standard; ${INSTEAD[tagName] ?? STANDARD}`);
  let children = await walkAll(node.children, context);
  if (/^(ul|ol|table|thead|tbody|tr)$/.test(name)) children = children.filter((child) => !isBlank(child));
  return [element(name, name === "ol" && Number(properties.start) > 1 ? { start: Number(properties.start) } : {}, children)];
}

const INLINE = new Set(["a", "strong", "em", "del", "code", "br", "nl-peek", "nl-define"]);
/** @param {any} node */
const isInline = (node) => node.type === "text" || INLINE.has(node.tagName) || (node.tagName === "nl-math" && !node.properties.display);

/** Words that stand between blocks, put in paragraphs. @param {Node[]} nodes */
function loose(nodes) {
  /** @type {Node[]} */
  const out = [];
  /** @type {Node[]} */
  let run = [];
  const close = () => {
    if (run.some((node) => !isBlank(node))) out.push(element("p", {}, run));
    run = [];
  };
  for (const node of nodes) {
    if (isInline(node)) run.push(node);
    else { close(); out.push(node); }
  }
  close();
  return out;
}

/* ---------------------------------------------------------------- formats -- */

/**
 * `$5 and $10` is money, not a formula: as GitHub and Pandoc do, a formula's dollar signs
 * touch it, and no digit follows the closing one. @param {string} source
 */
const keepMoney = (source) => () => (/** @type {any} */ tree) => {
  const visit = (/** @type {any} */ node) => {
    node.children?.forEach((/** @type {any} */ child, /** @type {number} */ index) => {
      if (child.type !== "inlineMath") return visit(child);
      const { start, end } = child.position;
      const raw = source.slice(start.offset, end.offset);
      if (!raw.startsWith("$$") && (/^\$\s|\s\$$/.test(raw) || /\d/.test(source[end.offset] ?? ""))) node.children[index] = { type: "text", value: raw, position: child.position };
    });
  };
  visit(tree);
};

/** @param {string} source */
function markdownTree(source) {
  const processor = unified().use(remarkParse).use(remarkGfm).use(remarkMath).use(keepMoney(source));
  const tree = processor.runSync(processor.parse(source));
  const raw = (/** @type {any} */ node) => {
    if (node.type === "html" && !/^<!--[\s\S]*-->$/.test(node.value.trim())) refuse(`line ${node.position.start.line}: HTML inside Markdown is not read; write it in Markdown, or use newsletter.html`);
    if (/^footnote/.test(node.type)) refuse(`line ${node.position.start.line}: footnotes are not in the standard; write [term](#more "what it means")`);
    node.children?.forEach(raw);
  };
  raw(tree);
  return unified().use(remarkRehype).runSync(/** @type {any} */ (tree));
}

/** @param {string} source */
function textTree(source) {
  const children = source.trim().split(/\n\s*\n/).map((block) => ({
    type: "element", tagName: "p", properties: {},
    children: block.trim().split("\n").flatMap((line, index) => [
      ...(index ? [element("br")] : []),
      ...line.split(/(https:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((part, at) => (at % 2 ? element("a", { href: part }, [text(part)]) : text(part))),
    ]),
  }));
  return { type: "root", children };
}

/** @param {any} node @param {string} tagName @returns {any} */
function find(node, tagName) {
  if (node.tagName === tagName) return node;
  for (const child of node.children ?? []) {
    const found = find(child, tagName);
    if (found) return found;
  }
  return undefined;
}

/** @param {any} node @param {any} target @returns {boolean} */
function remove(node, target) {
  const at = (node.children ?? []).indexOf(target);
  if (at >= 0) { node.children.splice(at, 1); return true; }
  return (node.children ?? []).some((/** @type {any} */ child) => remove(child, target));
}

/** Nothing but HTML's own head matter may stand in the head. @param {any} tree @param {Context} context */
function checkHead(tree, context) {
  const head = find(tree, "head");
  for (const node of head?.children ?? []) {
    if (node.type !== "element" || node.tagName === "title") continue;
    if (node.tagName === "meta" && !/refresh|set-cookie/i.test(String(node.properties.httpEquiv ?? ""))) continue;
    refuse(`${context.line(node)}<${node.tagName}> is not in the standard; ${INSTEAD[node.tagName] ?? STANDARD}`);
  }
  const root = find(tree, "html");
  for (const node of [root, find(tree, "body")]) {
    for (const name of Object.keys(node?.properties ?? {})) if (name !== "lang") refuse(`${context.line(node)}<${node.tagName}> has ${name}=; the standard sets every style, so remove it`);
  }
  return { title: oneLine(plain(find(head ?? tree, "title") ?? { children: [] })), body: find(tree, "body") };
}

/**
 * @param {string} name
 * @param {string} source
 * @param {{ reader?: CodeReader, depth: number, inside?: string, whole?: { heading?: Node[], title?: string } }} options
 * @returns {Promise<Node[]>}
 */
async function convert(name, source, { reader, depth, inside, whole }) {
  const clean = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!clean.trim()) refuse(`${inside ? `${inside} ` : "it "}is empty`);
  const ending = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  const prefix = inside ? `${inside}, ` : "";
  /** @type {Context} */
  const context = {
    reader, depth, base: posix.dirname(name) === "." ? "" : posix.dirname(name), markdown: ending === "md" || ending === "markdown",
    line: (node) => (node?.position?.start?.line ? `${prefix}line ${node.position.start.line}: ` : prefix),
  };
  if (ending === "tex") {
    if (/\\(documentclass|usepackage|section|begin\{document\})/.test(clean)) refuse(`${prefix}only formulas can be included from LaTeX, not a whole document`);
    return [mathNode(clean, true, prefix)];
  }
  /** @type {any} */
  let tree;
  if (context.markdown) tree = markdownTree(clean);
  else if (ending === "txt") tree = textTree(clean);
  else {
    const parsed = unified().use(rehypeParse).parse(clean);
    const { title, body } = checkHead(parsed, context);
    if (whole) whole.title = title;
    tree = body;
  }
  if (ending === "txt" && whole) {
    const [first, ...rest] = clean.trim().split("\n");
    whole.heading = [text(first.trim())];
    tree = textTree(rest.join("\n"));
  }
  const heading = find(tree, "h1");
  if (heading) {
    if (whole) {
      whole.heading = await walkAll(heading.children, context);
      remove(tree, heading);
    } else heading.tagName = "h2";
  }
  return loose(await walkAll(tree.children ?? [], context));
}

const MISSING = { html: "it needs a <title>, which becomes the subject", md: "it needs a # heading, which becomes the subject", txt: "its first line becomes the subject, and it is empty" };
export const SUBJECT_LIMIT = 200;

/**
 * Read a newsletter file. Throws NewsletterProblem, in words for its author, when it
 * breaks the standard.
 *
 * @param {string} name    newsletter.html, newsletter.md or newsletter.txt
 * @param {string} source
 * @param {CodeReader} [reader]  Needed only when the file names code from its repository.
 * @returns {Promise<NewsletterDoc & { heading: Node[] }>}
 */
export async function readNewsletter(name, source, reader) {
  /** @type {{ heading?: Node[], title?: string }} */
  const whole = {};
  const children = await convert(name, source, { reader, depth: 0, whole });
  const subject = oneLine((whole.title || plain({ children: whole.heading ?? [] })).replace(/[\u0000-\u001f\u007f{}]/g, " "));
  const ending = /** @type {"html"|"md"|"txt"} */ (name.slice(name.lastIndexOf(".") + 1));
  if (!subject || (ending === "html" && !whole.title)) refuse(MISSING[ending]);
  if (subject.length > SUBJECT_LIMIT) refuse(`its subject is over ${SUBJECT_LIMIT} characters`);
  if (!children.length) refuse("it has a subject and nothing else");
  const first = /** @type {any} */ (children[0]);
  if (first.tagName === "p") first.tagName = "nl-lead";
  let definitions = 0;
  const number = (/** @type {any} */ node) => {
    // Numbered here so that the email's links and the page's list agree.
    if (node.tagName === "nl-define") node.properties.id = `def-${definitions += 1}`;
    node.children?.forEach(number);
  };
  const heading = whole.heading ?? [text(subject)];
  number({ children: [...heading, ...children] });
  return { subject, heading, children };
}

/**
 * Any file as a piece of a newsletter, without the rule about subjects: what `--to-html`
 * turns into standard HTML.
 *
 * @param {string} name
 * @param {string} source
 * @param {CodeReader} [reader]
 */
export async function readPiece(name, source, reader) {
  if (!/\.(md|markdown|html?|txt|tex)$/i.test(name)) return [element("nl-code", { language: languageOf(name), code: source.replace(/\r\n?/g, "\n").replace(/\s+$/, "") })];
  return convert(name, source, { reader, depth: 1 });
}
