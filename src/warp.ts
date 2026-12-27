/**
 * The jump: from one place on the site to another through hyperspace.
 *
 * It is the browser's own view transition, inside a page (src/jump.ts) and from
 * page to page (src/page-motion.ts) alike. The place you leave goes dark, the
 * stars run into lines, and the world you are going to grows out of the middle
 * until it stands where it belongs. The browser holds the page back for none of
 * it: a new page is there and ready before the first line is drawn.
 *
 * This file puts up the lines and names the world. The stylesheet moves them.
 * Any key, click, swipe or turn of the wheel ends the jump at once.
 */

/** Two layers of lines, one after the other, so that they keep coming. */
const LAYERS = 2;
const LINES = 90;
/** Somebody still rolling the wheel as they press a link does not end the jump by it. */
const SETTLE_MS = 180;

const root = document.documentElement;

/** Lines out of the middle of a 2 by 2 square, longer the further out. */
function lines(layer: number): string {
  let d = "";
  for (let line = 0; line < LINES; line += 1) {
    // An even turn with the golden angle, so that no two lie on each other.
    const angle = (line + layer / LAYERS) * 2.39996;
    const near = 0.08 + 0.72 * ((line * 7 + layer * 3) % LINES) / LINES;
    const far = near * 1.45 + 0.03;
    const [x, y] = [Math.cos(angle), Math.sin(angle)];
    d += `M${(x * near).toFixed(3)} ${(y * near).toFixed(3)}L${(x * far).toFixed(3)} ${(y * far).toFixed(3)}`;
  }
  return `<svg viewBox="-1 -1 2 2" preserveAspectRatio="xMidYMid slice"><path d="${d}" /></svg>`;
}

/** The world a part of the page stands for: the first one that is on the screen. */
function worldIn(part: ParentNode | null | undefined): HTMLElement | undefined {
  return Array.from(part?.querySelectorAll<HTMLElement>("[data-world]") ?? []).find((el) => {
    const box = el.getBoundingClientRect();
    return box.width > 1 && box.bottom > 0 && box.top < window.innerHeight && el.checkVisibility({ visibilityProperty: true });
  });
}

/** The world to land at for a part of the page: its own, or the one in the sky just before it. */
export function worldFor(part: Element | null | undefined): HTMLElement | undefined {
  return worldIn(part) ?? worldIn(part?.previousElementSibling);
}

/** Say which world the trip is to. Returns what takes the name off again. */
export function nameWorld(world: HTMLElement | undefined): () => void {
  world?.style.setProperty("view-transition-name", "world");
  return () => world?.style.removeProperty("view-transition-name");
}

/** Put up the lines, for as long as `trip` lasts, and let the visitor cut it short. */
export function warp(trip: ViewTransition): void {
  const space = document.createElement("div");
  space.className = "warp";
  space.setAttribute("aria-hidden", "true");
  space.innerHTML = Array.from({ length: LAYERS }, (_, layer) => `<div>${lines(layer)}</div>`).join("");
  document.body.append(space);
  root.setAttribute("data-jump", "");

  const since = performance.now();
  const skip = (event: Event): void => {
    if (event.type === "wheel" && performance.now() - since < SETTLE_MS) return;
    trip.skipTransition();
  };
  const ways = ["keydown", "wheel", "touchstart"] as const;
  for (const way of ways) window.addEventListener(way, skip, { passive: true, capture: true });
  const done = (): void => {
    for (const way of ways) window.removeEventListener(way, skip, { capture: true });
    space.remove();
    root.removeAttribute("data-jump");
  };
  trip.finished.then(done, done);
}
