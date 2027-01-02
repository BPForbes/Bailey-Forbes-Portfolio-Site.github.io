// Rendered-page accessibility audit (see tools/README.md). Needs a server:
//   node tools/audit-a11y.mjs [http://localhost:4173]
// CHROMIUM=/path/to/chromium uses a browser other than Playwright's own.
// Rendered-page audit: text contrast against the real painted background,
// standalone target sizes, horizontal overflow, focus-ring visibility and the
// Display control's keyboard behaviour — in every theme/contrast rendering. What
// a closed panel holds is left out, then everything is opened and audited too.
// Then what a press, an address, Back and very large text do (see further down).
import { chromium } from "playwright";
const base = process.argv[2] ?? "http://localhost:4173";
const pages = ["/home/", "/projects/", "/projects/flinstone/", "/projects/homework-central/", "/projects/keyquorum/", "/projects/qpu/", "/projects/devops-team/", "/projects/emr/", "/projects/mitm-lab/", "/404.html"];
const renderings = [
  { tag: "dark", prefs: { theme: "dark", contrast: "standard" } },
  { tag: "light", prefs: { theme: "light", contrast: "standard" } },
  { tag: "dark-hc", prefs: { theme: "dark", contrast: "high" } },
  { tag: "light-hc", prefs: { theme: "light", contrast: "high" } },
];
const widths = [320, 768, 1280];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined });
let problems = 0;
const say = (m) => { problems++; console.log("  !! " + m); };

const CONTRAST_SCRIPT = (scope) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r,g,b,a=1] = m[1].split(",").map(Number); return {r,g,b,a}; };
  const lum = ({r,g,b}) => { const f = (c) => { c/=255; return c<=0.03928? c/12.92 : ((c+0.055)/1.055)**2.4; }; return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b); };
  const ratio = (a,b) => { const la=lum(a), lb=lum(b); return (Math.max(la,lb)+0.05)/(Math.min(la,lb)+0.05); };
  const blend = (fg, bg) => ({ r: fg.r*fg.a + bg.r*(1-fg.a), g: fg.g*fg.a + bg.g*(1-fg.a), b: fg.b*fg.a + bg.b*(1-fg.a), a: 1 });
  const bgOf = (el) => {
    let node = el; let acc = null;
    while (node && node !== document.documentElement) {
      const cs = getComputedStyle(node); const c = parse(cs.backgroundColor);
      if (c && c.a > 0) { acc = acc ? blend(acc, c) : (c.a === 1 ? c : c); if (c.a === 1) return acc; }
      node = node.parentElement;
    }
    const body = parse(getComputedStyle(document.body).backgroundColor);
    return acc ? blend(acc, body) : body;
  };
  const out = [];
  const walker = document.createTreeWalker(document.querySelector(scope ?? "body"), NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walker.nextNode())) {
    const text = n.textContent.trim(); if (!text) continue;
    const el = n.parentElement; if (!el) continue;
    if (el.closest("[hidden], script, style, noscript, iframe, .visually-hidden, .skip-link, :disabled")) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") continue;
    const rect = el.getBoundingClientRect(); if (rect.width === 0 || rect.height === 0) continue;
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const fgb = fg.a < 1 ? blend(fg, bg) : fg;
    const size = parseFloat(cs.fontSize); const weight = parseInt(cs.fontWeight, 10) || 400;
    const large = size >= 24 || (size >= 18.66 && weight >= 700);
    const r = ratio(fgb, bg);
    if (r < (large ? 3 : 4.5)) out.push({ text: text.slice(0, 40), r: +r.toFixed(2), fg: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`, size, sel: el.className || el.tagName });
  }
  return out;
};

const TARGET_SCRIPT = (scope) => {
  const out = [];
  for (const el of document.querySelectorAll(`${scope ?? ""} :is(a, button, input, select, textarea, summary, [tabindex])`)) {
    if (el.closest("[hidden], .visually-hidden, .skip-link") || !el.checkVisibility({ visibilityProperty: true })) continue;
    const cs = getComputedStyle(el);
    // Pressing the label is pressing the radio button or the checkbox.
    const r = (el.matches("[type=radio], [type=checkbox]") && el.labels[0] || el).getBoundingClientRect(); if (r.width === 0 || r.height === 0) continue;
    const parent = el.parentElement;
    const inline = el.tagName === "A" && parent && parent.textContent.trim().length > el.textContent.trim().length + 2 && cs.display === "inline";
    if (inline) continue;
    if (r.width < 24 || r.height < 24) out.push({ sel: el.className || el.tagName, text: (el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return out;
};

// Every focusable element shows a ring at least 2px wide.
const RING_SCRIPT = (scope) => {
  const out = [];
  for (const e of document.querySelectorAll(`${scope ?? ""} :is(a, button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]))`)) {
    if (e.disabled || e.closest("[hidden]") || !e.checkVisibility({ visibilityProperty: true }) || e.getBoundingClientRect().width === 0) continue;
    const name = `${e.className || e.tagName} ${(e.textContent || "").trim().slice(0, 20)}`;
    e.focus({ focusVisible: true });
    const cs = getComputedStyle(e);
    if (document.activeElement !== e) out.push("UNFOCUSABLE " + name);
    else if (cs.outlineStyle === "none" || parseFloat(cs.outlineWidth) < 2) out.push(name);
  }
  return out;
};

/** How far the rocket, or a timeline's, is from the row it belongs at: level with the row, or with the top of its mark. */
const CAR_SCRIPT = (selector) => {
  const row = document.querySelector(selector);
  const car = row.closest("[data-flight], .tl-graph")?.querySelector("[data-rocket], .tl-rocket")?.getBoundingClientRect();
  if (!car) return 0;
  const mark = row.querySelector(".tl-mark")?.getBoundingClientRect();
  if (mark) return Math.round(car.top - mark.top);
  const floor = row.getBoundingClientRect();
  return Math.round(car.top + car.height / 2 - floor.top - floor.height / 2);
};

// Press every row that opens something: it stays under the finger, whatever opens or
// closes above it, and the rocket comes to it. (Not in a timeline beside the write-up: that
// one is pinned to the window, and scrolling the page would not hold its rows.)
const PRESS_SCRIPT = async (carAt) => {
  const offBy = new Function(`return (${carAt})`)();
  const settled = async () => { for (let frame = 0; frame < 4; frame += 1) await new Promise(requestAnimationFrame); };
  const out = [];
  const rows = document.querySelectorAll('main label:has([type="radio"][aria-controls]), .tl-node');
  for (const [index, row] of [...rows].entries()) {
    if (!row.checkVisibility()) continue;
    const name = row.textContent.trim().replace(/\s+/g, " ").slice(0, 40);
    row.setAttribute("data-pressed", String(index));
    window.scrollBy({ top: row.getBoundingClientRect().top - 300, behavior: "instant" });
    await settled();
    const from = row.getBoundingClientRect().top;
    row.click();
    await settled();
    const moved = Math.round(row.getBoundingClientRect().top - from);
    const pinned = row.closest(".project-rail > *");
    if (Math.abs(moved) > 2 && !(pinned && getComputedStyle(pinned).position === "sticky")) out.push(`"${name}" moved ${moved}px when it was pressed`);
    const off = offBy(`[data-pressed="${index}"]`);
    if (Math.abs(off) > 2) out.push(`the rocket stands ${off}px from "${name}"`);
  }
  return out;
};

const addresses = ["/home/#education", "/home/#role-baker-hill-intern", "/home/#contact", "/projects/devops-team/#sprint", "/projects/mitm-lab/#security-demo"];

const behaviour = async (width) => {
  // With less motion everything is in its place at once, so there is nothing to wait for.
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
  await ctx.route("**/challenges.cloudflare.com/**", (r) => r.abort());
  const page = await ctx.newPage();
  const open = async (path) => { await page.goto(base + path, { waitUntil: "load" }); await page.waitForTimeout(500); };

  for (const path of pages) {
    await open(path);
    for (const problem of await page.evaluate(PRESS_SCRIPT, String(CAR_SCRIPT))) say(`${width}px ${path}: ${problem}`);
  }

  for (const path of addresses) {
    await open("/projects/");
    await open(path);
    const gap = await page.evaluate(() => {
      const part = document.getElementById(location.hash.slice(1));
      return part.checkVisibility({ visibilityProperty: true }) ? Math.round(part.getBoundingClientRect().top - document.querySelector(".site-header").getBoundingClientRect().bottom) : NaN;
    });
    if (!(gap >= -2 && gap <= 80)) say(`${width}px ${path} opens ${gap}px below the header`);
  }

  await open("/home/");
  await page.locator("label:has(#pick-qpu)").click();
  await page.waitForTimeout(400);
  await page.locator("#project-qpu a:visible").last().click();
  await page.waitForURL("**/projects/qpu/**");
  await page.goBack({ waitUntil: "load" });
  if (!await page.locator("#pick-qpu").isChecked()) say(`${width}px: Back does not open the project that was open`);

  // One ride with everything moving.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open("/home/#experience");
  await page.locator("label:has(#stop-ground)").click();
  await page.waitForFunction(() => !document.querySelector("[data-flight]").hasAttribute("data-moving"), null, { timeout: 6000 }).catch(() => say(`${width}px: the rocket never arrives`));
  const off = await page.evaluate(CAR_SCRIPT, "label:has(#stop-ground)");
  if (Math.abs(off) > 2) say(`${width}px: after its flight the rocket stands ${off}px from its stop`);
  await ctx.close();
};

// The browser's own text size, doubled (WCAG 1.4.4): nothing runs off the side of a phone.
const largeText = async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route("**/challenges.cloudflare.com/**", (r) => r.abort());
  const page = await ctx.newPage();
  await (await ctx.newCDPSession(page)).send("Page.setFontSizes", { fontSizes: { standard: 32, fixed: 26 } });
  for (const path of pages) {
    await page.goto(base + path, { waitUntil: "load" });
    await page.waitForTimeout(300);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (wide > 0) say(`390px ${path} with text at 200%: ${wide}px of sideways scrolling`);
  }
  await ctx.close();
};

await Promise.all([behaviour(320), behaviour(390), behaviour(1280), largeText(), ...renderings.map(async (rendering) => {
  for (const width of widths) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 } });
    await ctx.addInitScript((p) => { try { localStorage.setItem("bf-display", JSON.stringify(p)); } catch {} }, rendering.prefs);
    await ctx.route("**/challenges.cloudflare.com/**", (r) => r.abort());
    for (const path of pages) {
      const page = await ctx.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      page.on("console", (m) => { if (m.type() === "error" && !/turnstile|challenges|net::ERR|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
      await page.goto(base + path, { waitUntil: "networkidle" }).catch(() => {});
      await page.waitForTimeout(300);
      const label = `${rendering.tag} ${width}px ${path}`;
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      if (overflow) say(`${label}: horizontal overflow (${await page.evaluate(() => document.documentElement.scrollWidth)} > ${width})`);
      const attrs = await page.evaluate(() => [document.documentElement.getAttribute("data-theme"), document.documentElement.getAttribute("data-contrast")]);
      if (attrs[0] !== rendering.prefs.theme || attrs[1] !== rendering.prefs.contrast) say(`${label}: prefs not applied ${attrs}`);
      const low = await page.evaluate(CONTRAST_SCRIPT);
      for (const l of low) say(`${label}: contrast ${l.r} "${l.text}" ${l.fg} on ${l.bg} (${l.sel}, ${l.size}px)`);
      const small = await page.evaluate(TARGET_SCRIPT);
      for (const t of small) say(`${label}: target ${t.w}x${t.h} "${t.text}" (${t.sel})`);
      if (errors.length) say(`${label}: errors ${errors.join(" | ")}`);
      // The Display control, keyboard only, once per page in the first rendering/width.
      if (rendering.tag === "dark" && width === 1280) {
        const toggle = page.locator(".display-toggle");
        await toggle.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
        const open = await page.locator("#display-panel").isVisible();
        const focused = await page.evaluate(() => document.activeElement?.id);
        if (!open || focused !== "display-theme-dark") say(`${label}: panel open=${open} focus=${focused}`);
        // The sheet is open and nothing is mid-transition: audit its own text
        // and targets now, before the theme is changed below. (After a switch,
        // links inside not-yet-revealed content keep their old colour until
        // they scroll into view, which would be reported as a false failure.)
        for (const l of await page.evaluate(CONTRAST_SCRIPT)) say(label + ": sheet contrast " + l.r + ' "' + l.text + '" (' + l.sel + ")");
        for (const t of await page.evaluate(TARGET_SCRIPT)) say(label + ": sheet target " + t.w + "x" + t.h + ' "' + t.text + '" (' + t.sel + ")");
        await page.keyboard.press("ArrowRight");
        const theme = await page.evaluate(() => document.documentElement.getAttribute("data-theme"));
        if (theme !== "light") say(`${label}: arrow key did not switch theme (got ${theme})`);
        const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("bf-display")));
        if (stored.theme !== "light") say(`${label}: not persisted ${JSON.stringify(stored)}`);
        await page.keyboard.press("Escape");
        // Closing is a transition; wait for the sheet to be hidden, not a fixed delay.
        await page.locator("#display-panel").waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
        const closed = await page.locator("#display-panel").isHidden();
        const back = await page.evaluate(() => document.activeElement?.className);
        if (!closed || !/display-toggle/.test(back)) say(`${label}: Escape close=${closed} focus=${back}`);
        const rings = await page.evaluate(RING_SCRIPT);
        for (const r of rings) say(`${label}: no focus ring on ${r}`);
      }
      // The compact menu is a bottom sheet: keyboard open, content, close, focus.
      if (rendering.tag === "dark" && width === 320) {
        const navToggle = page.locator(".nav-toggle");
        await navToggle.focus(); await page.keyboard.press("Enter"); await page.waitForTimeout(600);
        const visible = await page.locator("#nav-sheet").isVisible();
        const links = await page.locator("#nav-sheet a").count();
        const expanded = await navToggle.getAttribute("aria-expanded");
        if (!visible || links !== 5 || expanded !== "true") say(label + ": nav sheet visible=" + visible + " links=" + links + " expanded=" + expanded);
        for (const l of await page.evaluate(CONTRAST_SCRIPT)) say(label + ": nav sheet contrast " + l.r + ' "' + l.text + '" (' + l.sel + ")");
        for (const t of await page.evaluate(TARGET_SCRIPT)) say(label + ": nav sheet target " + t.w + "x" + t.h + ' "' + t.text + '" (' + t.sel + ")");
        await page.keyboard.press("Escape");
        await page.locator("#nav-sheet").waitFor({ state: "hidden", timeout: 3000 }).catch(() => {});
        const closedNav = await page.locator("#nav-sheet").isHidden();
        const backTo = await page.evaluate(() => document.activeElement?.className);
        if (!closedNav || !/nav-toggle/.test(backTo)) say(label + ": nav sheet Escape closed=" + closedNav + " focus=" + backTo);
      }
      // Everything a fold-out holds, then what the radio buttons open, one after another.
      if (width === 1280) {
        const folded = await page.evaluate(() => { const shut = [...document.querySelectorAll("main details:not([open])")]; for (const fold of shut) fold.open = true; return shut.length; });
        if (folded) {
          await page.waitForLoadState("networkidle"); await page.waitForTimeout(600);
          for (const l of await page.evaluate(CONTRAST_SCRIPT, "main")) say(`${label} unfolded: contrast ${l.r} "${l.text}" ${l.fg} on ${l.bg} (${l.sel})`);
          for (const t of await page.evaluate(TARGET_SCRIPT, "main")) say(`${label} unfolded: target ${t.w}x${t.h} "${t.text}" (${t.sel})`);
          for (const r of await page.evaluate(RING_SCRIPT, "main")) say(`${label} unfolded: no focus ring on ${r}`);
        }
        const radios = page.locator('input[type="radio"][aria-controls]:not(:checked)');
        for (const id of await radios.evaluateAll((all) => all.map((radio) => radio.id))) {
          const panel = "#" + await page.evaluate((i) => { const radio = document.getElementById(i); radio.click(); return radio.getAttribute("aria-controls"); }, id);
          await page.waitForFunction((s) => document.querySelector(s).checkVisibility({ visibilityProperty: true }), panel, { timeout: 3000 }).catch(() => say(`${label}: ${id} opened nothing`));
          for (const l of await page.evaluate(CONTRAST_SCRIPT, panel)) say(`${label} ${panel}: contrast ${l.r} "${l.text}" ${l.fg} on ${l.bg} (${l.sel})`);
          for (const t of await page.evaluate(TARGET_SCRIPT, panel)) say(`${label} ${panel}: target ${t.w}x${t.h} "${t.text}" (${t.sel})`);
          for (const r of await page.evaluate(RING_SCRIPT, panel)) say(`${label} ${panel}: no focus ring on ${r}`);
        }
      }
      await page.close();
    }
    await ctx.close();
  }
})]);
await browser.close();
console.log(problems === 0 ? "AUDIT CLEAN" : `AUDIT: ${problems} problems`);
