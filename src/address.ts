/**
 * The part of a page its address names (`/home/#contact`), and how to get there.
 */

export function partInAddress(): HTMLElement | null {
  try {
    return document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
  } catch {
    return null; // Not an address of ours: a stray "%" in the hash.
  }
}

/**
 * Scroll to where `part` belongs, under the header. A panel around it may still
 * be on its way in, and scrollIntoView() would go to where it is by now.
 */
export function goTo(part: HTMLElement, behavior: ScrollBehavior): void {
  let top = -(parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0);
  top -= parseFloat(getComputedStyle(part).scrollMarginTop) || 0;
  for (let el: Element | null = part; el instanceof HTMLElement; el = el.offsetParent) {
    top += el.offsetTop + (el === part ? 0 : el.clientTop);
  }
  window.scrollTo({ top, behavior });
}

/**
 * A page opened on one of its parts has to stay there while script puts things
 * in above it. Call this first, and what it returns last: the part is then where
 * it was in the window. If it was not in the window, nothing happens.
 */
export function holdPart(): () => void {
  const part = partInAddress();
  const at = part?.getBoundingClientRect().top ?? -1;
  // Older browsers cannot say whether it is visible; they are taken to say yes.
  if (!part || part.checkVisibility?.() === false || at < 0 || at > window.innerHeight) return () => {};
  return () => window.scrollBy({ top: part.getBoundingClientRect().top - at, behavior: "instant" });
}
