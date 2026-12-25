/**
 * Something heavy from another site (a lab, the forms' robot check) starts when
 * the visitor is close to it, not when the page opens.
 */

/** Runs `start` once, when `place` comes within `margin` of the window. */
export function whenNear(place: Element, margin: string, start: () => void): void {
  if (!("IntersectionObserver" in globalThis)) {
    start();
    return;
  }
  const watch = new IntersectionObserver(
    (entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      watch.disconnect();
      start();
    },
    { rootMargin: margin },
  );
  watch.observe(place);
}
