import { goTo } from "./address.js";
import { prefersReducedMotion } from "./display.js";
import { nameWorld, warp, worldFor } from "./warp.js";
const FROM = "[data-site-header], dialog";
function mountJumps() {
  document.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link?.closest(FROM) || link.origin !== window.location.origin || link.pathname !== window.location.pathname) return;
    const part = link.hash === "" ? document.getElementById("main") : document.getElementById(link.hash.slice(1));
    if (!part || link.hash === "#main" || prefersReducedMotion() || !("startViewTransition" in document)) return;
    event.preventDefault();
    const place = part.id === "main" ? part.querySelector("section") : part;
    let unname = () => {
    };
    const trip = document.startViewTransition(() => {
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
    const heading = place?.querySelector("h1, h2");
    const arrived = () => {
      unname();
      if (!heading || document.querySelector("dialog:modal")) return;
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    };
    trip.finished.then(arrived, arrived);
  });
}
export {
  mountJumps
};
