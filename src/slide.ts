import { prefersReducedMotion } from "./display.js";

/**
 * How a page makes room when something opens in it.
 *
 * On a phone a panel opens under the button that was pressed, and in a timeline
 * the chosen entry opens where it stands. The layout changes in one step. The
 * pressed row is then held where it was on the screen, by scrolling the page,
 * and everything else is shown on its way from where it was: the other rows,
 * the panel that closes, the one that opens, and the page above and below, each
 * along with the row it touches. Nothing crosses anything else, so it reads as
 * one sheet of paper that folds shut in one place and open in another.
 *
 * Only transforms and clips are animated, all alike, so the parts stay together
 * and the page is laid out once.
 */

/** The curve is --ease-move in css/styles.css: an easy start and a soft landing. */
export const SLIDE = { duration: 460, easing: "cubic-bezier(0.2, 0, 0, 1)" } as const;

/** Cut off `less` above its foot. The other sides are left open, for a focus ring. */
const cutAt = (less: string): string => `inset(-6rem -6rem ${less} -6rem)`;
const WHOLE = cutAt("0px");
const CLEAR = "rgba(0, 0, 0, 0)";

/**
 * How far down the page was when the visitor last saw it. By the time a choice
 * is heard, a page that became shorter has been pulled up already. After Back or
 * a reload the browser may have scrolled before this runs.
 */
let seenAt = globalThis.scrollY ?? 0;
globalThis.addEventListener?.("scroll", () => (seenAt = window.scrollY), { passive: true });

/** Where the rows of a list stand, to compare with after a change. */
export interface Places {
  /**
   * How far each row is below the first one on show. Not where it is on the
   * page: something above the list may have grown since, and that is not for
   * the list to undo.
   */
  readonly tops: readonly number[];
  readonly heights: readonly number[];
  /** How high the box around them is, panels included. */
  readonly end: number;
}

export function placesOf(rows: readonly HTMLElement[], box: HTMLElement): Places {
  const first = rows.find((row) => !row.hidden)?.offsetTop ?? 0;
  return {
    tops: rows.map((row) => row.offsetTop - first),
    heights: rows.map((row) => row.offsetHeight),
    end: box.offsetHeight,
  };
}

/**
 * Slide something in from `shift` pixels away. A slide that is still running is
 * taken over from where it is. Returns how far away it starts.
 */
function slideFrom(what: HTMLElement, shift: number): number {
  const from = shift + new DOMMatrixReadOnly(getComputedStyle(what).transform).m42;
  if (Math.abs(from) >= 0.5) what.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], SLIDE);
  return from;
}

/** Something became `more` pixels higher: show them while what is under it makes way. */
function uncover(what: HTMLElement, more: number): void {
  const still = /^inset\(\S+ \S+ ([\d.]+)px/.exec(getComputedStyle(what).clipPath)?.[1] ?? 0;
  what.animate([{ clipPath: cutAt(`${more + Number(still)}px`) }, { clipPath: WHOLE }], SLIDE);
}

/**
 * A panel that closes folds up under its row. It takes no room any more:
 * css/styles.css lifts it out of the layout while it leaves.
 */
function foldUp(panel: HTMLElement, shift: number): void {
  panel.setAttribute("data-leaving", "");
  slideFrom(panel, shift);
  const fold = panel.animate([{ clipPath: WHOLE, opacity: 1 }, { clipPath: cutAt("100%"), opacity: 0 }], { ...SLIDE, fill: "forwards" });
  fold.onfinish = () => stopLeaving(panel);
}

/** It has left; or it was chosen again, or something else was, before it had. */
function stopLeaving(panel: HTMLElement | null | undefined): void {
  if (!panel?.hasAttribute("data-leaving")) return;
  panel.getAnimations().forEach((one) => one.cancel());
  panel.removeAttribute("data-leaving");
}

/**
 * A picture of a row as it is now. After the change it is laid over the row, so
 * that what closes in it can be seen folding up.
 */
export function pictureOf(row: HTMLElement): HTMLElement {
  const picture = document.createElement("div");
  picture.className = row.className;
  Object.assign(picture.dataset, row.dataset, { picture: "" });
  picture.append(...Array.from(row.cloneNode(true).childNodes));
  picture.querySelectorAll("[id]").forEach((one) => one.removeAttribute("id"));
  picture.setAttribute("aria-hidden", "true");
  picture.inert = true;
  return picture;
}

/** Only what the row no longer has shows, from under its last line. */
function foldInto(row: HTMLElement, picture: HTMLElement, height: number, less: number): void {
  row.append(picture);
  const from = height - (parseFloat(getComputedStyle(row.firstElementChild ?? row).paddingBottom) || 0);
  const cut = (foot: number): string => `inset(${from}px 0 ${foot}px)`;
  const fold = picture.animate([{ clipPath: cut(0), opacity: 1 }, { clipPath: cut(less), opacity: 0 }], { ...SLIDE, fill: "forwards" });
  fold.onfinish = () => picture.remove();
}

/** A neighbour goes along, if it can be seen on the way. `over` a colour, it hides what it passes. Returns from how far. */
function goAlong(one: HTMLElement, shift: number, over: boolean): number {
  const { position, backgroundColor } = getComputedStyle(one);
  if (position !== "static" && position !== "relative") return 0;
  const { top, bottom, height } = one.getBoundingClientRect();
  const page = window.innerHeight;
  if (height === 0 || Math.max(bottom, bottom + shift) < -page || Math.min(top, top + shift) > 2 * page) return 0;
  const from = slideFrom(one, shift);
  if (over && backgroundColor === CLEAR) {
    const ground = { backgroundColor: getComputedStyle(document.body).backgroundColor };
    one.animate([ground, ground], SLIDE);
  }
  return from;
}

/**
 * The page above the box slides with its first row, and the page below with its
 * end. A band of colour that the box stands in has its new edges at once: it is
 * drawn as far as the old ones, and what stands next to it slides over that.
 */
function slideAround(box: HTMLElement, above: number, below: number, sky?: HTMLElement | null): void {
  for (let at: HTMLElement | null = box; at !== null && at !== document.body; at = at.parentElement) {
    const { position, backgroundColor } = getComputedStyle(at);
    // A column that is pinned to the window takes up the change by itself.
    if (position === "sticky") return;
    const band = backgroundColor !== CLEAR;
    const foot = at.offsetTop + at.offsetHeight;
    let up = 0;
    let down = 0;
    for (const one of Array.from(at.parentElement?.children ?? [])) {
      if (one === at || one === sky || !(one instanceof HTMLElement)) continue;
      if (one.offsetTop < foot) up = Math.min(up, goAlong(one, above, band));
      else down = Math.max(down, goAlong(one, below, band));
    }
    if (band && up !== down) {
      const boxShadow = [up, down].map((y) => `0 ${y}px ${backgroundColor}`).join(", ");
      at.animate([{ boxShadow }, { boxShadow }], SLIDE);
    }
  }
}

/** What happened to a list. */
export interface Change {
  rows: readonly HTMLElement[];
  /** The box that holds the rows and their panels, and nothing else. */
  box: HTMLElement;
  before: Places;
  /** The row that was pressed. */
  chosen: number;
  /** One panel to a row, unless they are part of their rows. */
  panels?: readonly (HTMLElement | null)[];
  /** Which row closed, if that is to be seen; and, where its panel is part of it, how it looked. */
  was?: number;
  picture?: HTMLElement | null;
  /** The box the panels share, where they all open in one place. */
  cell?: HTMLElement | null;
  /** Hangs from the first row, beside the others. */
  sky?: HTMLElement | null;
  /** Off where scrolling the page would not move the rows, because the box is pinned to the window. */
  hold?: boolean;
}

/**
 * Settle a list after a panel opened between its rows or under them, or a row
 * grew. Does nothing where nothing moved, which is every layout where the
 * panels stand beside the rows.
 */
export function settleRows({ rows, box, before, chosen, panels = [], was = -1, picture, cell, sky, hold = true }: Change): void {
  const now = placesOf(rows, box);
  const same = (key: "tops" | "heights"): boolean => now[key].every((value, index) => value === before[key][index]);
  if (now.end === before.end && same("tops") && same("heights")) return;
  panels.forEach(stopLeaving);
  box.querySelectorAll("[data-picture]").forEach((one) => one.remove());

  if (hold) window.scrollBy({ top: (now.tops[chosen] ?? 0) - (before.tops[chosen] ?? 0), behavior: "instant" });
  // A key press or the rocket can choose a row that is not on the screen.
  if (hold && panels.length > 0) rows[chosen]?.scrollIntoView({ block: "nearest", behavior: "instant" });
  const scrolled = window.scrollY - seenAt;
  seenAt = window.scrollY;
  if (prefersReducedMotion()) return;

  const grown = now.end - before.end;
  const shifts = rows.map((_, index) => (before.tops[index] ?? 0) - (now.tops[index] ?? 0) + scrolled);
  rows.forEach((row, index) => {
    slideFrom(row, shifts[index] ?? 0);
    const height = now.heights[index] ?? 0;
    const more = height - (before.heights[index] ?? 0);
    if (more > 0) uncover(row, more);
    else if (more < 0 && index === was && picture) foldInto(row, picture, height, -more);
  });
  if (sky) {
    slideFrom(sky, scrolled);
    const { backgroundColor } = getComputedStyle(sky);
    if (grown > 0) uncover(sky, grown);
    else sky.animate([`0 ${-grown}px ${backgroundColor}`, `0 0 ${backgroundColor}`].map((boxShadow) => ({ boxShadow })), SLIDE);
  }
  slideAround(box, scrolled, scrolled - grown, sky);

  if (cell) {
    if (grown > 0) uncover(cell, grown);
    return;
  }
  const closed = panels[was];
  if (closed && was !== chosen) foldUp(closed, shifts[was] ?? 0);
  const opened = panels[chosen];
  opened?.animate([{ clipPath: cutAt("100%"), opacity: 0 }, { clipPath: WHOLE, opacity: 1 }], SLIDE);
}

/**
 * Settle a list whose rows were all replaced by the next ones: they come in
 * from the side they were waiting on. The button under them that was pressed
 * is held in its place, so it can be pressed again.
 */
export function turnPage(rows: readonly HTMLElement[], box: HTMLElement, before: Places, direction: number, hold: boolean): void {
  const grown = placesOf(rows, box).end - before.end;
  if (hold) window.scrollBy({ top: grown, behavior: "instant" });
  const scrolled = window.scrollY - seenAt;
  seenAt = window.scrollY;
  if (prefersReducedMotion()) return;
  const inside = { clipPath: "inset(0 -6rem)" };
  box.animate([inside, inside], SLIDE);
  for (const row of rows) row.animate([{ opacity: 0, transform: `translateY(${direction * 3}rem)` }, { opacity: 1, transform: "none" }], SLIDE);
  slideAround(box, scrolled, scrolled - grown);
}
