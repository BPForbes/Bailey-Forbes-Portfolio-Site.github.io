/**
 * Experience updates: read the #experience section of home/index.html and
 * compare two snapshots of it, so the newsletter can announce what changed.
 *
 * There is no HTML parser dependency, so parseExperience is a strict scanner
 * for exactly the markup the page uses today. Anything else (an entry without
 * an id, a missing heading, an unknown tag nesting, an unknown entity) throws,
 * so a redesign fails loudly instead of silently announcing nothing.
 *
 * Comparison is on text only. Tags, SVG, comments, whitespace and entity
 * spelling never count as a change. The text of a
 * <span data-project-version="..."> is masked when comparing, so a version
 * sync alone is never an update (the real text is still what events carry).
 *
 * diffExperience(before, after) returns { events, removed }:
 *   - no baseline (before missing or empty): no events, nothing removed.
 *   - a role in `after` with a new id: "role-added" (the whole role).
 *   - a role with the same id and different text: "role-updated", with the
 *     role as it reads now and `changes`: { title, org, when } flags,
 *     bullets { added, changed } and chips { added }. Bullets match by
 *     position when both sides have the same count (a differing one is
 *     "changed", carrying its new text); otherwise by set difference (every
 *     bullet not present before is "added"). Chips match by topic.
 *   - figures match by label. A new label or a changed value is a change; the
 *     "figures" event lists the changed figures as they read now.
 *   - a role that disappears makes no event; it is listed in `removed` for the
 *     caller to log. Removed bullets, chips and figures make no event.
 *
 * Event ids are experience:<sha12>:<roleId|figures>:<kind>. The hash covers
 * the event's content, so handling the same commit twice yields the same id
 * (the Worker de-duplicates) and a later edit yields a new one.
 */
import { createHash } from "node:crypto";

const ROLE_ID = /^role-[a-z0-9]+(-[a-z0-9]+)*$/;
const VERSION_MASK = "\u0000version\u0000";
const VOID_TAGS = new Set(["br", "img", "hr", "input", "meta", "link"]);
const HASH_LENGTH = 12;

const NAMED_ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  mdash: "—", ndash: "–", middot: "·", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  times: "×", eacute: "é",
};

function fail(message) {
  throw new Error(`experience markup: ${message}`);
}

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body) => {
    if (body[0] === "#") {
      const hex = body[1].toLowerCase() === "x";
      const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (code === 0 || code > 0x10ffff) fail(`unexpected structure: character reference ${whole} is not allowed`);
      return String.fromCodePoint(code);
    }
    const decoded = NAMED_ENTITIES[body.toLowerCase()];
    if (decoded === undefined) fail(`unexpected structure: unknown entity ${whole}`);
    return decoded;
  });
}

const collapse = (text) => text.replace(/\s+/g, " ").trim();

function sliceExperience(html) {
  const start = html.search(/<section\b[^>]*\bid="experience"/);
  if (start < 0) fail('unexpected structure: no <section id="experience">');
  const end = html.indexOf("</section>", start);
  if (end < 0) fail("unexpected structure: experience section is not closed");
  return html.slice(start, end + "</section>".length);
}

function stripNoise(markup) {
  return markup
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, "")
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, "")
    .replace(
      /<span\b[^>]*\bdata-project-version="[^"]*"[^>]*>([\s\S]*?)<\/span>/g,
      (_whole, inner) => `${VERSION_MASK}${inner}${VERSION_MASK}`,
    );
}

function parseAttributes(source) {
  const attributes = {};
  const pattern = /([a-zA-Z_:][-\w:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  for (const match of source.matchAll(pattern)) {
    attributes[match[1].toLowerCase()] = decodeEntities(match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attributes;
}

function buildTree(markup) {
  const root = { tag: "#root", attributes: {}, children: [] };
  const stack = [root];
  const tokens = /<(\/?)([a-zA-Z][\w-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>|([^<]+)|(<)/g;
  for (const match of markup.matchAll(tokens)) {
    const [, closing, rawTag, attributeSource, selfClosing, text, stray] = match;
    const top = stack[stack.length - 1];
    if (stray) fail("unexpected structure: stray '<'");
    if (text !== undefined) {
      top.children.push({ text });
      continue;
    }
    const tag = rawTag.toLowerCase();
    if (closing) {
      if (top.tag !== tag) fail(`unexpected structure: </${tag}> closes <${top.tag}>`);
      stack.pop();
      continue;
    }
    const node = { tag, attributes: parseAttributes(attributeSource), children: [] };
    top.children.push(node);
    if (!selfClosing && !VOID_TAGS.has(tag)) stack.push(node);
  }
  if (stack.length > 1) fail(`unexpected structure: <${stack[stack.length - 1].tag}> is never closed`);
  return root;
}

const isElement = (node) => node.tag !== undefined;
const hasClass = (node, name) => (node.attributes.class ?? "").split(/\s+/).includes(name);
const elementsOf = (node) => node.children.filter(isElement);

function descendants(node, test, found = []) {
  for (const child of elementsOf(node)) {
    if (test(child)) found.push(child);
    descendants(child, test, found);
  }
  return found;
}

function only(node, test, what) {
  const found = descendants(node, test);
  if (found.length !== 1) fail(`unexpected structure: expected one ${what}, found ${found.length}`);
  return found[0];
}

function rawText(node) {
  return node.children.map((child) => (isElement(child) ? rawText(child) : child.text)).join("");
}

/** Plain text: entities decoded, whitespace collapsed. `masked` hides versions. */
function textOf(node, masked) {
  const raw = decodeEntities(rawText(node));
  const text = masked
    ? raw.replace(new RegExp(`${VERSION_MASK}[\\s\\S]*?${VERSION_MASK}`, "g"), "{version}")
    : raw.replaceAll(VERSION_MASK, "");
  return collapse(text);
}

const withMasked = (real, masked) =>
  Object.defineProperty(real, "masked", { value: masked, enumerable: false });

function parseFigures(section) {
  const list = only(section, (n) => n.tag === "dl" && hasClass(n, "stat-list"), "dl.stat-list");
  return elementsOf(list).map((entry) => {
    if (entry.tag !== "div") fail(`unexpected structure: <${entry.tag}> inside dl.stat-list`);
    const term = only(entry, (n) => n.tag === "dt", "dt");
    const detail = only(entry, (n) => n.tag === "dd", "dd");
    return withMasked(
      { value: textOf(term, false), label: textOf(detail, false) },
      { value: textOf(term, true), label: textOf(detail, true) },
    );
  });
}

function parseChip(chip) {
  const topic = chip.attributes["data-topic"];
  if (!topic) fail("unexpected structure: chip without data-topic");
  return { topic, label: textOf(chip, false) };
}

function parseRole(article) {
  const id = article.attributes.id;
  if (!id) fail("experience entry has no id");
  if (!ROLE_ID.test(id)) fail(`experience entry id "${id}" does not match ${ROLE_ID}`);
  const org = only(article, (n) => n.tag === "p" && hasClass(n, "org"), "p.org");
  const link = descendants(org, (n) => n.tag === "a")[0];
  const bullets = descendants(article, (n) => n.tag === "li");
  const role = {
    id,
    title: textOf(only(article, (n) => n.tag === "h3", "h3"), false),
    org: textOf(org, false),
    when: textOf(only(article, (n) => n.tag === "p" && hasClass(n, "when"), "p.when"), false),
    bullets: bullets.map((li) => textOf(li, false)),
    chips: descendants(article, (n) => n.tag === "span" && hasClass(n, "chip")).map(parseChip),
  };
  if (link) role.orgHref = link.attributes.href ?? "";
  const masked = { ...role, bullets: bullets.map((li) => textOf(li, true)) };
  return withMasked(role, masked);
}

function parseRoles(section) {
  const list = only(section, (n) => n.tag === "div" && hasClass(n, "experience"), "div.experience");
  const roles = elementsOf(list).map((child) => {
    if (child.tag !== "article") fail(`unexpected structure: <${child.tag}> inside div.experience`);
    return parseRole(child);
  });
  const seen = new Set();
  for (const { id } of roles) {
    if (seen.has(id)) fail(`duplicate experience entry id "${id}"`);
    seen.add(id);
  }
  return roles;
}

export function parseExperience(html) {
  const section = buildTree(stripNoise(sliceExperience(html)));
  return { figures: parseFigures(section), roles: parseRoles(section) };
}

function diffBullets(before, after) {
  if (before.masked.bullets.length === after.masked.bullets.length) {
    const changed = after.bullets.filter((_, i) => after.masked.bullets[i] !== before.masked.bullets[i]);
    return { added: [], changed };
  }
  const known = new Set(before.masked.bullets);
  return { added: after.bullets.filter((_, i) => !known.has(after.masked.bullets[i])), changed: [] };
}

function diffChips(before, after) {
  const known = new Set(before.chips.map((chip) => chip.topic));
  return { added: after.chips.filter((chip) => !known.has(chip.topic)) };
}

function diffRole(before, after) {
  const changes = {
    title: before.title !== after.title,
    org: before.masked.org !== after.masked.org || before.orgHref !== after.orgHref,
    when: before.when !== after.when,
    bullets: diffBullets(before, after),
    chips: diffChips(before, after),
  };
  const touched =
    changes.title || changes.org || changes.when ||
    changes.bullets.added.length || changes.bullets.changed.length || changes.chips.added.length;
  return touched ? changes : null;
}

function diffFigures(before, after) {
  const previous = new Map(before.map((figure) => [figure.masked.label, figure.masked.value]));
  return after.filter((figure) => previous.get(figure.masked.label) !== figure.masked.value);
}

function makeEvent(kind, subject, content) {
  const digest = createHash("sha256").update(JSON.stringify([kind, subject, content])).digest("hex");
  return { id: `experience:${digest.slice(0, HASH_LENGTH)}:${subject}:${kind}`, kind, ...content };
}

const hasBaseline = (before) => Boolean(before && (before.roles?.length || before.figures?.length));

export function diffExperience(before, after) {
  const events = [];
  const removed = [];
  if (!hasBaseline(before)) return { events, removed };
  const earlier = new Map(before.roles.map((role) => [role.id, role]));
  for (const role of after.roles) {
    const old = earlier.get(role.id);
    earlier.delete(role.id);
    if (!old) {
      events.push(makeEvent("role-added", role.id, { roleId: role.id, role }));
      continue;
    }
    const changes = diffRole(old, role);
    if (changes) events.push(makeEvent("role-updated", role.id, { roleId: role.id, role, changes }));
  }
  removed.push(...earlier.values());
  const figures = diffFigures(before.figures, after.figures);
  if (figures.length) events.push(makeEvent("figures", "figures", { figures }));
  return { events, removed };
}

const HOME_URL = "https://bailey-forbes.com/home/";

/**
 * The parser's events in the shape POST /api/newsletter/experience takes: flat, with a
 * title and a link into the page. A role event lists the bullets that are new or changed
 * (every bullet for a new role); changes are flags; a figure is its label and its value
 * now.
 */
export function toWorkerEvents(events) {
  return events.map((event) => {
    if (event.kind === "figures") {
      return {
        id: event.id,
        kind: "figures",
        title: "Figures",
        href: `${HOME_URL}#experience`,
        figures: event.figures.map((figure) => ({ label: figure.label, to: figure.value })),
      };
    }
    const { role } = event;
    const bullets = event.kind === "role-added"
      ? role.bullets
      : [...event.changes.bullets.added, ...event.changes.bullets.changed];
    const flags = event.kind === "role-updated"
      ? Object.fromEntries(["title", "org", "when"].filter((key) => event.changes[key]).map((key) => [key, true]))
      : undefined;
    return {
      id: event.id,
      kind: event.kind,
      roleId: role.id,
      title: role.title,
      org: role.org,
      when: role.when,
      href: `${HOME_URL}#${role.id}`,
      ...(bullets.length ? { bullets } : {}),
      ...(flags && Object.keys(flags).length ? { changes: flags } : {}),
    };
  });
}
