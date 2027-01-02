/**
 * Draw a newsletter's formulas and diagrams: PNGs for the email, which shows neither
 * MathML nor SVG, and SVGs of the diagrams for the page. Each comes light and dark, on a
 * solid background, because some mail apps darken an email without changing its pictures.
 *
 * The browser comes in as an argument (Playwright's), like scripts/lib/release-capture.mjs.
 * Unlike a release's pictures these are part of what the newsletter says, so a failure
 * throws: the email waits rather than going out with a hole in it.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import katex from "katex";

import { CODE_DARK, CODE_LIGHT, DARK, LIGHT } from "../../newsletter-worker/email/tokens.mjs";
import { NewsletterProblem } from "./newsletter-code.mjs";
import { drawings } from "./newsletter-render.mjs";

const require = createRequire(import.meta.url);
const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const THEMES = /** @type {const} */ ({ light: { ...LIGHT, surface: CODE_LIGHT.surface }, dark: { ...DARK, surface: CODE_DARK.surface } });
const FONT = "Archivo, Arial, sans-serif";
/** A formula wider than the email would shrink; twice the pixels keeps it sharp. */
const SCALE = 2;
/** Emails are 552px wide inside; a diagram drawn for more than twice that cannot be read there. */
const MAX_DIAGRAM_WIDTH = 1104;

const fontFace = () => `@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${readFileSync(resolve(ROOT, "fonts/archivo-latin.woff2")).toString("base64")}) format("woff2");font-weight:100 900}`;

/** KaTeX's stylesheet with its fonts inside it, so the page needs no server. */
function katexCss() {
  const dist = dirname(require.resolve("katex/dist/katex.min.css"));
  return readFileSync(join(dist, "katex.min.css"), "utf8").replace(/src:url\((fonts\/[^)]+\.woff2)\)[^;}]*/g, (_match, file) => `src:url(data:font/woff2;base64,${readFileSync(join(dist, file)).toString("base64")}) format("woff2")`);
}

/** @param {(typeof THEMES)["light"|"dark"]} colours */
const mermaidConfig = (colours) => ({
  startOnLoad: false, securityLevel: "strict", htmlLabels: false, flowchart: { htmlLabels: false, useMaxWidth: false }, sequence: { useMaxWidth: false },
  theme: "base", fontFamily: FONT, deterministicIds: true,
  themeVariables: {
    fontFamily: FONT, fontSize: "16px", background: colours.card, darkMode: colours.card !== LIGHT.card,
    primaryColor: colours.surface, primaryTextColor: colours.text, primaryBorderColor: colours.muted, lineColor: colours.muted, textColor: colours.text,
    secondaryColor: colours.card, tertiaryColor: colours.card, secondaryTextColor: colours.text, tertiaryTextColor: colours.text,
    edgeLabelBackground: colours.card, clusterBkg: colours.card, clusterBorder: colours.hairline, noteBkgColor: colours.surface, noteTextColor: colours.text, noteBorderColor: colours.hairline,
  },
});

/** @param {any} page @param {any} node */
async function drawMath(page, node, /** @type {(typeof THEMES)["light"|"dark"]} */ colours) {
  const { tex, display } = node.properties;
  const html = katex.renderToString(tex, { displayMode: display, output: "html", strict: "ignore" });
  const measured = await page.evaluate(({ html, display, colour, background }) => {
    document.body.innerHTML = `<div id="draw" style="display:inline-block;white-space:nowrap;padding:${display ? "8px 0" : "2px 1px"};font-size:${display ? 18 : 16}px;line-height:1.3;color:${colour};background:${background}">${html}<span id="line" style="display:inline-block;width:0;height:0"></span></div>`;
    document.body.style.background = background;
    for (const one of document.querySelectorAll(".katex-display")) /** @type {HTMLElement} */ (one).style.margin = "0";
    return document.fonts.ready.then(() => {
      const box = /** @type {HTMLElement} */ (document.getElementById("draw")).getBoundingClientRect();
      const line = /** @type {HTMLElement} */ (document.getElementById("line")).getBoundingClientRect();
      return { drop: Math.round(box.bottom - line.bottom) };
    });
  }, { html, display, colour: colours.text, background: colours.card });
  return display ? {} : { drop: Math.max(0, measured.drop) };
}

/** @param {any} page @param {any} node */
async function drawDiagram(page, node, /** @type {(typeof THEMES)["light"|"dark"]} */ colours, /** @type {string} */ id) {
  const drawn = await page.evaluate(async ({ source, config, id, background }) => {
    const { mermaid } = /** @type {any} */ (window);
    mermaid.initialize(config);
    document.body.style.background = background;
    try {
      await document.fonts.load("16px Archivo");
      const { svg } = await mermaid.render(id, source);
      document.body.innerHTML = `<div id="draw" style="display:inline-block;background:${background}">${svg}</div>`;
      const element = /** @type {SVGSVGElement} */ (document.querySelector("#draw svg"));
      const box = element.viewBox.baseVal;
      element.style.maxWidth = "none";
      element.style.display = "block";
      element.setAttribute("width", String(Math.ceil(box.width)));
      element.setAttribute("height", String(Math.ceil(box.height)));
      return { svg: new XMLSerializer().serializeToString(element), width: Math.ceil(box.width), height: Math.ceil(box.height) };
    } catch (error) {
      return { problem: String(error instanceof Error ? error.message : error).split("\n").slice(0, 2).join(" ") };
    }
  }, { source: node.properties.source, config: mermaidConfig(colours), id, background: colours.card });
  const name = `the diagram "${node.properties.title}"`;
  if (drawn.problem) throw new NewsletterProblem(`${name} does not work: ${drawn.problem}`);
  if (drawn.width > MAX_DIAGRAM_WIDTH) throw new NewsletterProblem(`${name} is ${drawn.width}px wide and could not be read in an email; draw it top to bottom (flowchart TB), or with fewer boxes`);
  if (/<script|<foreignObject|\son\w+=|(?:href|src)="(?!#)/i.test(drawn.svg)) throw new NewsletterProblem(`${name} holds a link, script or HTML`);
  return drawn;
}

/**
 * Draw everything in `doc` into `dir`.
 *
 * @param {{ heading: any[], children: any[] }} doc
 * @param {{ browser: any, dir: string }} options
 * @returns {Promise<import("./newsletter-render.mjs").Pictures>}
 */
export async function drawPictures(doc, { browser, dir }) {
  const wanted = drawings(doc);
  /** @type {import("./newsletter-render.mjs").Pictures} */
  const pictures = {};
  if (!wanted.size) return pictures;
  const context = await browser.newContext({ viewport: { width: 1400, height: 1000 }, deviceScaleFactor: SCALE, offline: true });
  try {
    const page = await context.newPage();
    const face = fontFace();
    await page.setContent(`<!doctype html><style>${face}${katexCss()}body{margin:0}</style><body></body>`);
    if ([...wanted.values()].some((node) => node.tagName === "nl-diagram")) await page.addScriptTag({ path: resolve(ROOT, "node_modules/mermaid/dist/mermaid.min.js") });
    for (const [key, node] of wanted) {
      /** @type {any} */
      const picture = {};
      for (const theme of /** @type {const} */ (["light", "dark"])) {
        const colours = THEMES[theme];
        const file = `${key}-${theme}.png`;
        if (node.tagName === "nl-math") Object.assign(picture, await drawMath(page, node, colours));
        else {
          const drawn = await drawDiagram(page, node, colours, `${key}-${theme}`);
          const svg = `${key}-${theme}.svg`;
          writeFileSync(join(dir, svg), `${drawn.svg.replace(/(<svg\b[^>]*>)/, `$1<style>${face}</style>`)}\n`);
          picture.svg = { ...picture.svg, [theme]: { file: svg, width: drawn.width, height: drawn.height } };
        }
        const target = page.locator("#draw");
        const box = await target.boundingBox();
        await target.screenshot({ path: join(dir, file) });
        picture[theme] = { file, width: Math.ceil(box.width), height: Math.ceil(box.height) };
      }
      pictures[key] = picture;
    }
    return pictures;
  } finally {
    await context.close();
  }
}

/** Stand-ins of a plausible size, to check an email's length before anything is drawn. @param {{ heading: any[], children: any[] }} doc */
export function placeholderPictures(doc) {
  const drawn = (/** @type {string} */ file) => ({ file, width: 400, height: 200 });
  return Object.fromEntries([...drawings(doc).keys()].map((key) => [key, { light: drawn(`${key}-light.png`), dark: drawn(`${key}-dark.png`), drop: 4 }]));
}

/**
 * Playwright's Chromium, or the reason there is none. CHROMIUM names another copy, as it
 * does for tools/audit-a11y.mjs,
 * for a machine whose browser is not where this version of Playwright looks.
 */
export async function openBrowser() {
  try {
    const { chromium } = await import("playwright");
    return { browser: await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}) };
  } catch (error) {
    return { reason: error instanceof Error ? error.message.split("\n")[0] : "no browser" };
  }
}
