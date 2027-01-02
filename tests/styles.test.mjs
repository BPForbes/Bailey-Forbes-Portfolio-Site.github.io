/**
 * css/styles.css and the pages, read together.
 *
 * Nothing here needs a browser. Both are read as text, and where a question
 * needs it ("is this panel open once that button is picked?") the rules are
 * applied to the page the way a browser applies them. No test lists the
 * components it covers, so a new part of the stylesheet or a new set of radio
 * buttons is covered as soon as it is written.
 */

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const file = (path) => new URL(`../${path}`, import.meta.url);

/** The home page, the project index, every project page and the 404. */
const PAGES = [
  "home/index.html",
  "projects/index.html",
  ...readdirSync(file("projects")).map((name) => `projects/${name}/index.html`).filter((path) => existsSync(file(path))),
  "404.html",
];

/* ------------------------------------------------------ reading the files -- */

const blank = (text) => text.replace(/[^\n]/g, " ");

/** The line an index falls on. Ask in order: it only counts forward. */
function lineCounter(text) {
  let line = 1;
  let at = 0;
  return (index) => {
    for (; at < index; at += 1) if (text[at] === "\n") line += 1;
    return line;
  };
}

/** Split at a separator, except inside brackets and quotes. */
function split(text, separator) {
  const pieces = [""];
  let depth = 0;
  for (const [one] of text.matchAll(/"[^"]*"|'[^']*'|[\s\S]/g)) {
    if (one === "(" || one === "[") depth += 1;
    if (one === ")" || one === "]") depth -= 1;
    if (one === separator && depth === 0) pieces.push("");
    else pieces[pieces.length - 1] += one;
  }
  return pieces.map((piece) => piece.trim()).filter(Boolean);
}

/**
 * The stylesheet's rules in file order, each with the @-rules around it, its
 * selector, its declarations and where it is. An @-rule that holds
 * declarations itself, as @font-face does, is a rule without a selector.
 */
function readRules(css) {
  const lineAt = lineCounter(css);
  const rules = [];
  const open = [];
  let start = 0;
  // Quoted text and url() are stepped over whole: a brace in there opens nothing.
  for (const { 0: mark, index } of css.matchAll(/"[^"]*"|'[^']*'|url\([^"')]*\)|[{};]/g)) {
    if (mark.length > 1) continue;
    const text = css.slice(start, index);
    const words = text.trim().replace(/\s+/g, " ");
    const where = `css/styles.css:${lineAt(start + text.search(/\S|$/))}`;
    start = index + 1;
    const around = open.at(-1);
    if (mark === "{") {
      assert.ok(!around?.selector, `${where}: a rule inside a rule, which these tests cannot read`);
      const at = around?.at ?? [];
      open.push({ ...(words.startsWith("@") ? { at: [...at, words], selector: "" } : { at, selector: words }), declarations: [], where });
      rules.push(open.at(-1));
      continue;
    }
    const [, property, value, important] = /^([\w-]+) ?: ?(.*?)( ?! ?important)?$/.exec(words) ?? [];
    if (property) around?.declarations.push({ property, value, important: important !== undefined, where });
    if (mark === "}") assert.ok(open.pop(), `${where}: a closing brace with nothing to close`);
  }
  assert.equal(open.length, 0, `${open[0]?.where}: a block that is never closed`);
  return rules.filter((rule) => rule.declarations.length > 0);
}

const CSS = readFileSync(file("css/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, blank);
const RULES = readRules(CSS);

/** Every declaration of a property, or of all whose name fits a pattern, each with its rule. */
const DECLARATIONS = RULES.flatMap((rule) => rule.declarations.map((one) => ({ ...one, rule })));
const declared = (name) => DECLARATIONS.filter(({ property }) => (name instanceof RegExp ? name.test(property) : property === name));

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);

/** The nearest element, from this one outward, that passes. */
function closest(el, passes) {
  for (let one = el; one?.tag; one = one.parent) if (passes(one)) return one;
  return undefined;
}

/**
 * A page's elements in document order. Nesting is strict, as it is for the
 * newsletter's reader (scripts/lib/experience-diff.mjs): a tag closed in the
 * wrong place is a mistake a browser would quietly repair.
 */
function readPage(path, source = readFileSync(file(path), "utf8")) {
  const html = source
    .replace(/<!--[\s\S]*?-->|<!doctype[^>]*>/gi, blank)
    .replace(/(<(script|style)\b[^>]*>)([\s\S]*?)(<\/\2>)/gi, (_, opening, tag, body, closing) => opening + blank(body) + closing);
  const lineAt = lineCounter(html);
  const root = { tag: "", children: [], parent: null };
  const elements = [];
  let top = root;
  for (const { 0: token, 1: closing, 2: name, 3: inner, index } of html.matchAll(/<(\/?)([a-z][\w-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>|[^<]+/gi)) {
    const where = `${path}:${lineAt(index)}`;
    if (!name) {
      if (/\S/.test(token)) top.words = true;
    } else if (closing) {
      assert.equal(name.toLowerCase(), top.tag, `${where}: </${name}> closes the <${top.tag}> of ${top.where}`);
      top = top.parent;
    } else {
      const el = { tag: name.toLowerCase(), attributes: {}, children: [], parent: top, words: false, where };
      for (const [, key, double, single, bare] of inner.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|(\S+)))?/g)) {
        el.attributes[key.toLowerCase()] = double ?? single ?? bare ?? "";
      }
      top.children.push(el);
      elements.push(el);
      // "/>" closes a tag in a drawing only. In HTML a browser reads past it.
      if (!VOID_TAGS.has(el.tag) && !(inner.endsWith("/") && closest(el, ({ tag }) => tag === "svg"))) top = el;
    }
  }
  assert.equal(top, root, `${top.where}: this <${top.tag}> is never closed`);
  return elements;
}

/* ----------------------------------------- applying the rules to a page -- */

const TOKEN = /^(?:(\s*[>+~]\s*|\s+)|([.#]?)([\w-]+|\*)|\[([\w-]+)(?:([~|^$*]?=)["']?([^"'\]]*)["']?)?\]|(::?)([\w-]+))/;
const known = new Map();

/**
 * A list of selectors, read once. Each is a row of steps, a step being its
 * simple selectors and how it joins the step before. Its strength counts ids
 * first, then classes and states, then tags.
 */
function selectorsIn(list) {
  if (!known.has(list)) known.set(list, split(list, ",").map(readSelector));
  return known.get(list);
}

function readSelector(selector) {
  const steps = [{ joint: " ", parts: [] }];
  let strength = 0;
  for (let rest = selector; rest !== ""; ) {
    const [token, joint, sign, name, attribute, operator, value, colons, pseudo] = TOKEN.exec(rest) ?? assert.fail(`a selector these tests cannot read: ${selector}`);
    rest = rest.slice(token.length);
    if (joint) {
      // A selector inside :has() may start with its joint: ":has(> .choices)".
      if (steps.at(-1).parts.length > 0) steps.push({ parts: [] });
      steps.at(-1).joint = joint.trim() || " ";
      continue;
    }
    const part = attribute ? { kind: "[", name: attribute, operator, value } : { kind: colons ?? (sign || "tag"), name: pseudo ?? name };
    steps.at(-1).parts.push(part);
    if (colons && rest.startsWith("(")) {
      let end = 1;
      for (let depth = 1; depth > 0; end += 1) depth += rest[end] === "(" ? 1 : rest[end] === ")" ? -1 : 0;
      part.args = rest.slice(1, end - 1);
      rest = rest.slice(end);
    }
    if (/^(is|where|not|has)$/.test(pseudo)) part.list = selectorsIn(part.args);
    if (part.kind === "#") strength += 1e6;
    else if (part.list) strength += pseudo === "where" ? 0 : Math.max(...part.list.map((one) => one.strength));
    else if (part.kind !== "tag" && part.kind !== "::") strength += 1e3;
    else if (name !== "*") strength += 1;
  }
  return { steps, strength };
}

/** Whether a place in a row is one that :nth-child(2n + 1) and its like name. */
function inSeries(formula, place) {
  const [, every, first = "0"] = /^([+-]?\d*n)?\s*([+-]?\s*\d+)?$/.exec({ odd: "2n+1", even: "2n" }[formula] ?? formula) ?? assert.fail(`not a series: ${formula}`);
  const step = every === undefined ? 0 : Number(every.slice(0, -1).replace(/^[+-]?$/, "$&1"));
  const beyond = place - Number(first.replaceAll(" ", ""));
  return step === 0 ? beyond === 0 : beyond % step === 0 && beyond / step >= 0;
}

/** States of a page that is in use. The one in these tests just stands there. */
const IN_USE = /^(active|active-view-transition(-type)?|autofill|focus|focus-visible|focus-within|fullscreen|hover|invalid|modal|popover-open|target|user-invalid|visited)$/;

const family = (el) => [el, ...el.children.flatMap(family)];
const SCOPE = { parts: [{ kind: ":", name: "scope" }] };

/** Whether an element passes one simple selector. */
function fits(el, { kind, name, operator, value, args, list }, view, scope) {
  if (kind === "tag") return name === "*" || el.tag === name;
  if (kind === "#") return el.attributes.id === name;
  if (kind === "::") return false; // A piece drawn on an element, never the element.
  if (kind === ".") return (el.tag === "html" && name === "js" && view.script) || (el.attributes.class ?? "").split(/\s+/).includes(name);
  if (kind === "[") {
    // A fold-out opens without script, so what is in it is looked at open.
    const own = el.tag === "details" && name === "open" ? "" : el.attributes[name];
    if (own === undefined || operator === undefined) return own !== undefined;
    if (operator === "=") return own === value;
    if (operator === "~=") return own.split(/\s+/).includes(value);
    if (operator === "^=") return own.startsWith(value);
    if (operator === "$=") return own.endsWith(value);
    if (operator === "*=") return own.includes(value);
    return own === value || own.startsWith(`${value}-`);
  }
  if (name === "is" || name === "where") return list.some((one) => matches(el, one, view, scope));
  if (name === "not") return !list.some((one) => matches(el, one, view, scope));
  if (name === "has") {
    return view.has && list.some(({ steps }) => {
      const row = el.parent.children;
      const from = /[+~]/.test(steps[0].joint) ? row.slice(row.indexOf(el) + 1) : el.children;
      return from.flatMap(family).some((other) => matches(other, { steps: [SCOPE, ...steps] }, view, el));
    });
  }
  if (name === "scope") return el === scope;
  if (name === "root") return el.tag === "html";
  if (name === "checked") return view.picked.has(el);
  if (name === "disabled") return el.attributes.disabled !== undefined;
  if (name === "empty") return !el.words && el.children.length === 0;
  const [, end, alike] = /^(first|last|nth|nth-last)-(child|of-type)$/.exec(name) ?? [];
  if (end) {
    const row = el.parent.children.filter(({ tag }) => alike === "child" || tag === el.tag);
    const place = end.endsWith("last") ? row.length - row.indexOf(el) : row.indexOf(el) + 1;
    return end.startsWith("nth") ? inSeries(args, place) : place === 1;
  }
  assert.match(name, IN_USE, "a state these tests do not know");
  return false;
}

/** Whether an element fits a selector's last step, and has the company the steps before it ask for. */
function matches(el, { steps }, view, scope, last = steps.length - 1) {
  if (!el?.tag || !steps[last].parts.every((part) => fits(el, part, view, scope))) return false;
  if (last === 0) return true;
  const { joint } = steps[last];
  const next = /[+~]/.test(joint) ? (one) => one.parent.children[one.parent.children.indexOf(one) - 1] : (one) => one.parent;
  if (joint === ">" || joint === "+") return matches(next(el), { steps }, view, scope, last - 1);
  for (let one = next(el); one?.tag; one = next(one)) if (matches(one, { steps }, view, scope, last - 1)) return true;
  return false;
}

/** Whether a browser would use what is inside this @-rule. */
function applies(prelude, view) {
  const [, name, query] = /^@([\w-]+) ?(.*)$/.exec(prelude);
  if (name === "starting-style") return view.starting;
  if (name === "supports") return (/selector\(:has\(/.test(query) ? view.has : true) !== query.startsWith("not");
  if (name === "media" || name === "container") {
    // A container is taken to be as wide as the window, which the ones that lay out a panel nearly are.
    return split(query.replace(/^(?!not |all\b|screen\b|print\b)[\w-]+ (?=\()/, ""), ",").some((one) => one.split(" and ").every((part) => {
      const [, edge, side, size, unit] = /^\((min|max)-(width|height): ?([\d.]+)(rem|em|px)\)$/.exec(part) ?? [];
      if (edge) return (edge === "min" ? 1 : -1) * (view[side] - size / (unit === "px" ? 16 : 1)) >= 0;
      assert.match(part, /^(all|screen|print|\((prefers-[\w-]+|forced-colors|(any-)?(hover|pointer)): ?[\w-]+\))$/, "a question these tests do not know");
      return /^(all|screen)$|(no-preference|hover|fine)\)$/.test(part);
    }));
  }
  assert.match(name, /^(font-face|keyframes|page|property|view-transition)$/, "an @-rule these tests do not know");
  return false;
}

/** The windows a page is looked at in. Their sides are in rem. */
const PHONE = { on: "on a phone", width: 24.375, height: 52.75 };
const WIDE = { on: "on a wide screen", width: 80, height: 56.25 };

/**
 * One visitor's view of a page. `script` is whether scripting is on, which a
 * line in every <head> notes on <html>. `has` is whether the browser knows
 * :has(). `picked` holds the buttons and boxes that are checked.
 */
const look = (view) => ({ script: true, has: true, starting: false, picked: new Set(), ...view, settled: new Map() });

/** The declaration that settles a property for an element: the strongest that fits it, and of equals the last. */
function winner(el, property, view) {
  if (!view.settled.has(property)) {
    const rules = declared(property).filter(({ rule }) => rule.selector !== "" && rule.at.every((one) => applies(one, view)));
    view.settled.set(property, { rules, winners: new Map() });
  }
  const { rules, winners } = view.settled.get(property);
  if (!winners.has(el)) {
    let best = { strength: 0 };
    for (const one of rules) {
      const fitting = selectorsIn(one.rule.selector).filter((selector) => matches(el, selector, view));
      const strength = Math.max(...fitting.map((selector) => selector.strength)) + (one.important ? 1e9 : 0);
      if (strength >= best.strength) best = { ...one, strength };
    }
    winners.set(el, best);
  }
  return winners.get(el);
}

/** The declaration that takes an element off the page, for the eye, the Tab key and a screen reader alike. */
function removedBy(el, view) {
  const gone = closest(el, (one) => winner(one, "display", view).value === "none");
  if (gone) return winner(gone, "display", view);
  const nearest = closest(el, (one) => winner(one, "visibility", view).value);
  return nearest && winner(nearest, "visibility", view).value === "hidden" ? winner(nearest, "visibility", view) : undefined;
}

/** The declaration that keeps an element from being seen: one that removes it, or fades it out. */
function hiddenBy(el, view) {
  const faded = closest(el, (one) => Number.parseFloat(winner(one, "opacity", view).value) === 0);
  return faded ? winner(faded, "opacity", view) : removedBy(el, view);
}

/* ----------------------------------------------------- what a page holds -- */

/** Whether a picture says what it shows, in words that are read instead of it. */
const described = ({ attributes }) => Boolean(attributes.alt || attributes["aria-label"] || attributes["aria-labelledby"]);

/**
 * What a page says: elements with words of their own, and pictures that are
 * described. The letters inside a described drawing belong to the drawing. A
 * part with the hidden attribute is not on the page until a script brings it out.
 */
const saidIn = (elements) =>
  elements.filter((el) => {
    if (closest(el, ({ tag, attributes }) => tag === "head" || attributes.hidden !== undefined)) return false;
    const drawing = closest(el, (one) => one.attributes.role === "img" && described(one));
    return drawing ? drawing === el : el.words || (el.tag === "img" && described(el));
  });

const checkedIn = (elements) => new Set(elements.filter(({ attributes }) => attributes.checked !== undefined));

/** The radio buttons that open panels, and the panel one of them names. */
const openersIn = (elements) => elements.filter(({ tag, attributes }) => tag === "input" && attributes.type === "radio" && attributes["aria-controls"] !== undefined);
const panelOf = (button, elements) => elements.find(({ attributes }) => attributes.id === button.attributes["aria-controls"]);

const inside = (el, box) => closest(el, (one) => one === box) !== undefined;

/* ---------------------------------------------------------------- files -- */

test("the stylesheet loads nothing from outside the site, and every file it names exists", () => {
  assert.ok(!/@import/i.test(CSS), "an @import holds up the first paint");
  const site = "https://site.test";
  const addressesIn = (text) => [...text.matchAll(/url\(\s*["']?([^"')]+)/g)].map(([, address]) => new URL(address, `${site}/css/styles.css`));
  const problems = addressesIn(CSS)
    .filter(({ protocol, origin, pathname }) => protocol !== "data:" && (origin !== site || !existsSync(file(pathname.slice(1)))))
    .map(String);

  const fonts = declared("src").flatMap(({ value }) => addressesIn(value).map(({ pathname }) => pathname));
  assert.notEqual(fonts.length, 0, "no @font-face names a file");
  // The pages ask for the font before the stylesheet does. Under another address it would be fetched twice.
  for (const { attributes, where } of PAGES.flatMap((path) => readPage(path))) {
    if (attributes.rel === "preload" && attributes.as === "font" && !fonts.includes(attributes.href)) problems.push(`${where}: ${attributes.href}`);
  }
  assert.deepEqual(problems, []);
});

/* ---------------------------------------------------------- preferences -- */

/**
 * A preference is asked for by the system, in a media query, or with the
 * Display control, in an attribute on <html>. No one rule can say both, so
 * each is written twice, and a change made in one place only would reach some
 * of the people who need it and not the others.
 */
const PREFERENCES = [
  { name: "high contrast", system: "@media (prefers-contrast: more)", unlessChosen: ':root:not([data-contrast="standard"])', chosen: ':root[data-contrast="high"]' },
  { name: "less motion", system: "@media (prefers-reduced-motion: reduce)", unlessChosen: ':root:not([data-motion="full"])', chosen: ':root[data-motion="reduced"]' },
];

for (const { name, system, unlessChosen, chosen } of PREFERENCES) {
  test(`${name} is the same whether the system or the Display control asks for it`, () => {
    const written = ({ at, selector, declarations }, root) => ({
      at: at.filter((one) => one !== system),
      selector: selector.replaceAll(root, ":root"),
      declarations: declarations.map(({ property, value, important }) => `${property}: ${value}${important ? " !important" : ""}`),
    });
    const byChoice = RULES.filter(({ selector }) => selector.includes(chosen)).map((rule) => written(rule, chosen));
    const bySystem = RULES.filter(({ at }) => at.includes(system)).map((rule) => written(rule, unlessChosen));
    assert.notEqual(byChoice.length, 0, `no rule for ${chosen}`);
    assert.deepEqual(bySystem, byChoice);
  });
}

/* --------------------------------------------------------------- motion -- */

/** The --motion tokens as the page sets them, and as it sets them for less motion. */
const tokensOf = (selector) =>
  Object.fromEntries(declared(/^--motion-/).filter(({ rule }) => rule.selector === selector && rule.at.length === 0).map(({ property, value }) => [property, value]));
const MOTION = tokensOf(":root");
const LESS_MOTION = { ...MOTION, ...tokensOf(':root[data-motion="reduced"]') };

/** A time in milliseconds: 90ms, 0s, var(--motion-slow), calc(var(--motion-long) * 2). NaN when it is no time at all. */
function milliseconds(text, tokens) {
  const [, time, sign, factor] = /^calc\((.+) ([*/]) ([\d.]+)\)$/.exec(text) ?? [];
  if (time) return sign === "*" ? milliseconds(time, tokens) * factor : milliseconds(time, tokens) / factor;
  const [, token] = /^var\((--motion-[\w-]+)\)$/.exec(text) ?? [];
  if (token) return milliseconds(tokens[token] ?? "", tokens);
  const [, number, unit] = /^([\d.]+)(m?s)$/.exec(text) ?? [];
  return number * (unit === "s" ? 1000 : 1);
}

/** Every transition and animation, one by one. The first time in it is how long it takes; a second would be how long it waits. */
const MOVES = declared(/^(transition|animation)(-duration)?$/)
  .filter(({ value }) => value !== "none")
  .flatMap(({ property, value, where, rule }) => split(value, ",").map((item) => {
    const words = split(item, " ");
    return { property, words, rule, time: words.find((word) => !Number.isNaN(milliseconds(word, MOTION))), where: `${where}: ${property}: ${item}` };
  }));

test("every transition and animation names how long it takes, at most a second and a half", () => {
  const problems = MOVES.filter(({ time }) => time === undefined || milliseconds(time, MOTION) > 1500);
  assert.deepEqual(problems.map(({ where }) => where), [], "use a --motion token or a time in ms or s");
});

test("with less motion asked for, colours change and things fade, and nothing else takes any time", () => {
  // The two pages only cross over for someone who has not asked, so what plays then is free to move.
  const crossings = declared("navigation").filter(({ value, rule }) => value !== "none" && !rule.at.includes("@media (prefers-reduced-motion: no-preference)"));
  assert.deepEqual(crossings.map(({ where }) => where), []);

  const fades = (property) => /^(opacity|visibility|fill|stroke|(.+-)?color)$/.test(property);
  const problems = MOVES.filter(({ property, words, rule, time }) => {
    if (rule.selector.includes("::view-transition") || milliseconds(time ?? "0s", LESS_MOTION) === 0) return false;
    if (property === "transition") return !fades(words[0]);
    const frames = RULES.filter(({ at }) => at.some((one) => one.startsWith("@keyframes ") && words.includes(one.slice("@keyframes ".length))));
    return frames.length === 0 || !frames.every(({ declarations }) => declarations.every((one) => fades(one.property)));
  });
  assert.deepEqual(problems.map(({ where }) => where), [], "take the time from a --motion token that is 0 with less motion");
});

test("the menu sheet slides in from the side it goes back to", () => {
  // src/sheet.ts only opens and closes a <dialog>. That it slides is up to the
  // stylesheet: a place when closed, one when open, and the first again to
  // start from. A closed dialog is gone at once unless display and overlay wait
  // for the slide, and one with a display of its own would never be gone.
  const sheet = (open) => readPage("a sheet", `<html><body><dialog class="sheet" ${open}></dialog></body></html>`).at(-1);
  for (const size of [PHONE, WIDE]) {
    const closed = winner(sheet(""), "transform", look(size)).value;
    const open = winner(sheet("open"), "transform", look(size)).value;
    const start = winner(sheet("open"), "transform", look({ ...size, starting: true })).value;
    assert.equal(open, "none", size.on);
    assert.notEqual(closed, "none", size.on);
    assert.equal(start, closed, size.on);
    assert.equal(winner(sheet(""), "display", look(size)).value, undefined, size.on);
    const waits = split(winner(sheet(""), "transition", look(size)).value ?? "", ",");
    for (const one of [/^transform /, /^overlay .*allow-discrete$/, /^display .*allow-discrete$/]) {
      assert.ok(waits.some((wait) => one.test(wait)), `${size.on} the sheet has no transition like ${one}`);
    }
  }
});

/* ------------------------------------------------- seen, and not seen --- */

test("a part with the hidden attribute stays hidden, whatever its other rules say", () => {
  const hides = ({ rule, value, important }) => rule.selector === "[hidden]" && rule.at.length === 0 && value === "none" && important;
  assert.ok(declared("display").some(hides), "no [hidden] { display: none !important }");
  const rivals = declared("display").filter(({ value, important }) => important && value !== "none")
    // The browser itself draws nothing of what it only keeps for its own search.
    .filter(({ rule }) => rule.selector !== '[hidden="until-found"]')
    // What only keeps its place, so that the page does not jump when it comes.
    .filter(({ rule }) => !rule.declarations.some(({ property, value }) => property === "visibility" && value === "hidden"));
  assert.deepEqual(rivals.map(({ where }) => where), []);
});

test("what is closed on the screen is on the paper", () => {
  const printed = declared("content-visibility").filter(({ rule }) => rule.selector.includes('[hidden="until-found"]') && rule.at.includes("@media print"));
  assert.deepEqual(printed.map(({ value }) => value), ["visible"], "src/picker.ts leaves closed panels to the browser's search, which prints none of them");
});

test("advice for a mouse and advice for a finger are never both there, and never both gone", () => {
  // The site shows the mouse's, and a coarse pointer swaps the two.
  const shows = (selector, at) => declared("display").filter(({ rule }) => rule.selector === selector && rule.at.join() === at).map(({ value }) => value);
  const coarse = "@media (pointer: coarse)";
  assert.deepEqual([shows(".by-mouse", ""), shows(".by-touch", ""), shows(".by-mouse", coarse), shows(".by-touch", coarse)], [[], ["none"], ["none"], ["inline"]]);
  for (const path of PAGES) {
    const elements = readPage(path);
    const having = (name) => elements.filter(({ attributes }) => attributes.class === name).map(({ parent }) => parent);
    assert.deepEqual(having("by-mouse"), having("by-touch"), `${path}: one has no other`);
  }
});

test("text comes in the sizes the tokens name, and no others", () => {
  const steps = new Set(declared(/^--type-/).map(({ property }) => property));
  assert.ok(steps.size <= 9, `${steps.size} sizes`);
  const others = declared(/^font(-size)?$/).filter(({ value, rule }) => {
    if (value === "inherit" || steps.has(/^var\((.+)\)$/.exec(value)?.[1])) return false;
    // The size everything else is counted in, and code in a sentence, which follows the sentence.
    if (rule.selector.startsWith(":root") || (rule.selector === "code" && value.endsWith("em"))) return false;
    // A drawing is scaled as a whole, so its letters are counted in its own units.
    return !(value.endsWith("px") && /^\.(flow|loop|diagram)/.test(rule.selector));
  });
  assert.deepEqual(others.map(({ where, rule, value }) => `${where}: ${rule.selector} { ${value} }`), [], "use a --type token");
});

test("words for screen readers are out of sight, and still read out", () => {
  const style = Object.fromEntries(DECLARATIONS.filter(({ rule }) => rule.selector === ".visually-hidden").map(({ property, value }) => [property, value]));
  assert.equal(style.position, "absolute");
  assert.ok(style["clip-path"] ?? style.clip, "nothing cuts them away");
  assert.equal(style.display ?? style.visibility, undefined, "a screen reader skips what these two hide");
});

test("everything that takes the focus has the ring, and nothing takes the ring away", () => {
  const rings = declared("outline").filter(({ rule }) => /^(:where\(.+\))?:focus-visible$/.test(rule.selector) && rule.at.length === 0);
  assert.match(rings[0]?.value ?? "", /^[2-9]px solid var\(--focus\)$/);
  const without = declared(/^outline(-style|-width|-color)?$/).filter(({ value }) => /(^| )(none|0(px)?|transparent)( |$)/.test(value));
  assert.deepEqual(without.map(({ where, rule }) => `${where}: ${rule.selector}`), []);
});

/* -------------------------------------------------------- radio buttons -- */

test("every radio button that opens a panel has one of its own, and one in each set is picked to begin with", () => {
  const problems = [];
  for (const path of PAGES) {
    const elements = readPage(path);
    const openers = openersIn(elements);
    for (const { attributes, where } of openers) {
      const id = attributes["aria-controls"];
      const panels = elements.filter((el) => el.attributes.id === id).length;
      const buttons = openers.filter((one) => one.attributes["aria-controls"] === id).length;
      if (panels !== 1) problems.push(`${where}: #${id} is on the page ${panels} times`);
      if (buttons !== 1) problems.push(`${where}: #${id} is named by ${buttons} buttons`);
    }
    for (const [name, set] of Map.groupBy(openers, ({ attributes }) => attributes.name)) {
      const picked = set.filter((button) => checkedIn(elements).has(button)).length;
      if (picked !== 1) problems.push(`${set[0].where}: ${picked} of the buttons called "${name}" are checked`);
    }
  }
  assert.deepEqual(problems, []);
});

/**
 * Which panel a button opens is written in the page, in aria-controls. That it
 * does open is written in the stylesheet, today in three ways: by their ids,
 * `.picker:has(#pick-qpu:checked) #project-qpu`; by their places, the first
 * button and the first panel of a `data-picker="in-order"`; and by hiding the
 * rest, as the two contact forms do. This test looks for none of the three. It
 * picks each button in turn, applies the whole stylesheet, and asks what can be
 * read: all of the panel the button names, and nothing of the panels named by
 * the other buttons in its set. So it holds for a fourth way too.
 */
test("picking a radio button opens the panel it names, and closes the others in its set", () => {
  const problems = [];
  for (const path of PAGES) {
    const elements = readPage(path);
    const openers = openersIn(elements).filter((button) => panelOf(button, elements));
    const panels = new Map(openers.map((button) => [button, panelOf(button, elements)]));
    // A form that waits for its script is looked at as it is once the script has brought it out.
    for (const panel of panels.values()) delete panel.attributes.hidden;
    const said = saidIn(elements);

    /** What is checked once this button is picked, with the panel it may itself sit in opened first. */
    const pick = (button) => {
      const outer = openers.find((one) => inside(button, panels.get(one)));
      const before = outer ? pick(outer) : checkedIn(elements);
      return new Set([...before].filter(({ attributes }) => attributes.name !== button.attributes.name)).add(button);
    };

    for (const button of openers) for (const size of [PHONE, WIDE]) {
      const view = look({ ...size, picked: pick(button) });
      const when = `${size.on} with #${button.attributes.id} picked`;
      if (hiddenBy(button, view)) problems.push(`${button.where}: the button cannot be seen ${when}`);
      for (const other of openers.filter(({ attributes }) => attributes.name === button.attributes.name)) {
        const panel = panels.get(other);
        const words = said.filter((el) => inside(el, panel));
        if (other === button) {
          // A panel inside this one has buttons of its own.
          const own = words.filter((el) => closest(el, (one) => [...panels.values()].includes(one)) === panel);
          const unread = own.find((el) => hiddenBy(el, view));
          if (own.length === 0) problems.push(`${panel.where}: #${panel.attributes.id} says nothing`);
          if (unread) problems.push(`${unread.where}: cannot be read ${when}, because of ${hiddenBy(unread, view).rule.where}`);
        } else {
          const left = words.find((el) => !removedBy(el, view));
          if (left) problems.push(`${left.where}: is still there ${when}, which opens another panel`);
        }
      }
    }
  }
  assert.deepEqual(problems, []);
});

/* -------------------------------------------------- when something fails -- */

test("everything a page says can be reached with scripting off, before the script comes, and without :has()", () => {
  const problems = new Map();
  for (const path of PAGES) {
    const elements = readPage(path);
    const picked = checkedIn(elements);
    const openers = openersIn(elements);
    const said = saidIn(elements);
    const links = elements.filter(({ tag, attributes }) => tag === "a" && attributes.href);
    const pageOf = ({ attributes }) => attributes.href.split("#")[0];
    const here = `/${path.replace("index.html", "")}`;

    for (const script of [false, true]) for (const has of [false, true]) for (const size of [PHONE, WIDE]) {
      const view = look({ ...size, script, has, picked });
      for (const el of said) {
        const rule = hiddenBy(el, view)?.rule;
        if (!rule) continue;
        // A control. What it is there to open is looked at for itself.
        if (closest(el, ({ tag }) => ["button", "label", "legend"].includes(tag))) continue;
        // One click away: in a closed panel whose button can be seen.
        const button = openers.find((one) => !picked.has(one) && inside(el, panelOf(one, elements)));
        if (button && !hiddenBy(button, view)) continue;
        // A link to this page, or to one that a link in sight leads to as well.
        const link = closest(el, (one) => links.includes(one));
        if (link && (pageOf(link) === here || links.some((one) => pageOf(one) === pageOf(link) && !hiddenBy(one, view)))) continue;
        // Advice about a control that only a script can bring, or for the other sort of pointer.
        if (rule.selector.includes(":not(.js)") || /^\.(by-(mouse|touch)|flight-hint)$/.test(rule.selector)) continue;
        const problem = `${size.on}, scripting ${script ? "on" : "off"}, :has() ${has ? "known" : "unknown"}: ${rule.where} hides`;
        problems.set(problem, [...(problems.get(problem) ?? []), el.where]);
      }
    }
  }
  assert.deepEqual([...problems].map(([problem, places]) => `${problem} ${places[0]}${places.length > 1 ? ` and ${places.length - 1} more` : ""}`), []);
});
