import { goTo } from "./address.js";
import { prefersReducedMotion } from "./display.js";
import { nameWorld, warp, worldFor } from "./warp.js";

/**
 * Jumps inside the home page: a link in the header or on the star map to a part
 * of the page you are on goes through hyperspace (src/warp.ts). Links between
 * pages do the same in src/page-motion.ts.
 *
 * With reduced motion, or in a browser without view transitions, the link does
 * what a link does. A link in the text is left alone too: those are steps, and
 * this is for somebody who skips ahead.
 */
const FROM = "[data-site-header], dialog";

export function mountJumps(): void {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link?.closest(FROM) || link.origin !== window.location.origin || link.pathname !== window.location.pathname) return;
    const part = link.hash === "" ? document.getElementById("main") : document.getElementById(link.hash.slice(1));
    if (!part || link.hash === "#main" || prefersReducedMotion() || !("startViewTransition" in document)) return;

    event.preventDefault();
    const place = part.id === "main" ? part.querySelector("section") : part;
    let unname = (): void => {};
    const trip = document.startViewTransition(() => {
      // A new place in the history, as the link would have made; keep-open.ts hears of it.
      if (link.hash === "") {
        if (window.location.hash !== "") window.history.pushState(null, "", link.href);
        window.scrollTo({ top: 0, behavior: "instant" });
      } else {
        if (link.hash !== window.location.hash) window.location.hash = link.hash;
        goTo(part, "instant");
      }
      unname = nameWorld(worldFor(place));
      warp(trip);
    });
    const heading = place?.querySelector<HTMLElement>("h1, h2");
    const arrived = (): void => {
      unname();
      if (!heading || document.querySelector("dialog:modal")) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    };
    trip.finished.then(arrived, arrived);
  });
}
