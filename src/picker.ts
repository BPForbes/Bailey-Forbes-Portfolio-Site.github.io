import { goTo, partInAddress } from "./address.js";
import { reopen } from "./keep-open.js";
import { whenNear } from "./near.js";
import { placesOf, settleRows } from "./slide.js";

/**
 * Radio buttons that switch panels.
 *
 * The markup is a `[data-picker]` holding real radio buttons, each naming the
 * panel it opens in `aria-controls`. The stylesheet decides what shows, with
 * `:has(:checked)`, so the choice works before this module loads. Script adds
 * what CSS cannot:
 *
 *   - which side each closed panel waits on, so a panel arrives from the
 *     direction of its button and leaves the other way (`--side`);
 *   - on a phone, where a panel opens under its button, the tapped row stays
 *     under the finger, and everything that has to move slides to its new
 *     place (src/slide.ts), as does the page under panels of unequal height;
 *   - an address that points into a closed panel (`#education`, a link from an
 *     e-mail) opens it;
 *   - a panel the topic filter hides takes its button with it, and if it was
 *     the open one, the next one that is left opens instead;
 *   - the browser's own search still finds the words in a closed panel, and
 *     opens it (`hidden="until-found"`).
 */

const CONTROLS = 'input[type="radio"][aria-controls]';
/** Closed, but the browser may look inside, and opens it when it finds something. */
const UNTIL_FOUND = "until-found";
/** A panel that closes has left by then: longer than anything in css/styles.css moves it. */
const LEFT_MS = 800;

function radiosOf(root: ParentNode): HTMLInputElement[] {
  return Array.from(root.querySelectorAll<HTMLInputElement>(CONTROLS));
}

function panelOf(radio: HTMLInputElement | undefined): HTMLElement | null {
  return document.getElementById(radio?.getAttribute("aria-controls") ?? "");
}

/** Taken away by the topic filter, or by the form it belongs to. Closed is something else. */
function isGone(panel: HTMLElement | null | undefined): boolean {
  return panel?.hasAttribute("hidden") === true && panel.getAttribute("hidden") !== UNTIL_FOUND;
}

/** A panel that is about to be shown, or measured. */
function bringBack(panel: HTMLElement | null | undefined): void {
  if (panel?.getAttribute("hidden") === UNTIL_FOUND) panel.removeAttribute("hidden");
}

/** The button that opens the panel holding `target`, if it sits in one. */
function radioFor(target: Element): HTMLInputElement | undefined {
  const radios = radiosOf(document);
  for (let el: Element | null = target; el; el = el.parentElement) {
    const id = el.id;
    const radio = id ? radios.find((one) => one.getAttribute("aria-controls") === id) : undefined;
    if (radio) return radio;
  }
  return undefined;
}

/** Choose a button the way a visitor would, so everything that listens hears it. */
export function choose(radio: HTMLInputElement): void {
  if (radio.checked) return;
  radio.checked = true;
  radio.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Open the panel that holds `target`. Returns false when it is in none, or in one the topic filter hides. */
export function openPanelOf(target: Element): boolean {
  const radio = radioFor(target);
  if (!radio || isGone(panelOf(radio))) return false;
  choose(radio);
  return true;
}

/** True while the topic filter or the address, not the visitor, makes a choice: then nothing is held, and nothing slides. */
let quiet = false;

function quietly(act: () => void): void {
  quiet = true;
  act();
  quiet = false;
}

/** Follow the address into a closed panel, then bring the target into view. */
function followAddress(arriving = false): void {
  const target = partInAddress();
  if (!target) return;
  // Two frames: one for a panel to open, one for the page to have its height.
  const settled = (then: () => void): void => void requestAnimationFrame(() => requestAnimationFrame(then));
  if (!arriving) {
    if (openPanelOf(target)) settled(() => goTo(target, "auto"));
    return;
  }
  // The page opens on it. The browser scrolls there by itself as well, and by
  // what it sees, so the panel does not arrive: it is there.
  const panel = panelOf(radioFor(target));
  panel?.style.setProperty("transition", "none");
  quietly(() => {
    if (openPanelOf(target)) goTo(target, "instant");
  });
  settled(() => panel?.style.removeProperty("transition"));
}

function mountPicker(root: HTMLElement): void {
  const radios = radiosOf(root);
  const panels = radios.map(panelOf);
  const rows: HTMLElement[] = radios.map((radio) => radio.closest("label")).filter((label) => label !== null);
  const forms = panels.some((panel) => panel instanceof HTMLFormElement);
  // Under the two contact forms stand the robot check they share and the other ways to reach him.
  const under = forms ? Array.from(root.querySelectorAll<HTMLElement>("[data-turnstile], .contact-list")) : [];
  const moving = [...rows, ...under];
  const sky = root.querySelector<HTMLElement>("[data-sky]");
  const box = root.querySelector<HTMLElement>(":scope > .panels");
  /** Where each panel opens under its own button, the box around them is not drawn. */
  const cell = (): HTMLElement | null => (box && getComputedStyle(box).display !== "contents" ? box : null);

  const openIndex = (): number => radios.findIndex((radio) => radio.checked);
  let open = openIndex();
  let places = placesOf(moving, root);
  const remember = (): void => {
    open = openIndex();
    places = placesOf(moving, root);
  };
  const place = (): void => {
    const now = openIndex();
    panels.forEach((panel, index) => panel?.style.setProperty("--side", index < now ? "-1" : "1"));
  };

  let gone = "";
  const followFilter = (): void => {
    putAway();
    // Opening and closing panels changes their `hidden` too. That is not the filter.
    const now = panels.map(isGone).join();
    if (now === gone) return;
    gone = now;
    rows.forEach((row, index) => {
      row.hidden = isGone(panels[index]);
    });
    if (isGone(panels[openIndex()])) {
      const next = radios.find((_, index) => !isGone(panels[index]));
      if (next) quietly(() => choose(next));
    }
    remember();
  };

  const findable = !forms && "onbeforematch" in root && CSS.supports("selector(:has(*))");
  let later = 0;
  /**
   * Close the closed panels to everything but a search, once the one that is
   * leaving has left. The browser then keeps the height it last drew them in,
   * so every panel has to have been drawn: that is what the two frames are for.
   */
  const putAway = (after = LEFT_MS): void => {
    if (!findable) return;
    window.clearTimeout(later);
    later = window.setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = openIndex();
      panels.forEach((panel, index) => {
        if (index !== now && !panel?.hasAttribute("hidden")) panel?.setAttribute("hidden", UNTIL_FOUND);
      });
    })), after);
  };
  /** The panels have another width, or larger text: draw them all again, for their heights. */
  const measure = (): void => {
    panels.forEach(bringBack);
    putAway(0);
  };

  place();
  root.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement) || !radios.includes(event.target)) return;
    place();
    putAway();
    if (!quiet) settleRows({ rows: moving, box: root, before: places, chosen: openIndex(), panels, was: forms ? -1 : open, cell: cell(), sky });
    remember();
  });
  let width = 0;
  new ResizeObserver(() => {
    remember();
    if (root.offsetWidth === width) return;
    width = root.offsetWidth;
    measure();
  }).observe(root);
  document.addEventListener("display-change", measure);
  // A picture in a closed panel would only start to load when the panel opens.
  if (findable) {
    whenNear(root, "800px 0px", () => root.querySelectorAll("img").forEach((img) => (img.loading = "eager")));
  }

  const filtered = panels.filter((panel): panel is HTMLElement => panel?.hasAttribute("data-filter-item") ?? false);
  if (filtered.length > 0) {
    const watch = new MutationObserver(followFilter);
    for (const panel of filtered) watch.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    followFilter();
  }
}

export function mountPickers(): void {
  // Script keeps a chosen row where it is (src/slide.ts). A browser that has
  // scroll anchoring would do the same once more, and throw the page. It has to
  // be said of both: a part that is placed outside the flow of the page, such as
  // a hidden legend, does not listen to the first. Safari only takes notice when
  // it was said before the choice was made.
  document.documentElement.style.overflowAnchor = "none";
  document.body.style.overflowAnchor = "none";
  // On the way down, so it runs before any listener that measures.
  document.addEventListener("change", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.matches(CONTROLS)) bringBack(panelOf(event.target));
  }, true);
  // The browser found what the visitor looks for in a closed panel.
  document.addEventListener("beforematch", (event) => {
    if (event.target instanceof Element) openPanelOf(event.target);
  });
  // On a page that was here before, what was open wins over the address, and
  // the browser scrolls to where the visitor was.
  const wasHere = reopen();
  document.querySelectorAll<HTMLElement>("[data-picker]").forEach(mountPicker);
  if (!wasHere) followAddress(true);
  window.addEventListener("hashchange", () => followAddress());
  // A link to the address already in the bar fires no hashchange.
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href*="#"]') : null;
    if (link?.hash && link.hash === window.location.hash && link.pathname === window.location.pathname) followAddress();
  });
}
