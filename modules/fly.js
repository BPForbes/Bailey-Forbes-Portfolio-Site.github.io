import { goTo } from "./address.js";
import { prefersReducedMotion } from "./display.js";
const root = document.documentElement;
const BUSY = ["pointerdown", "keydown", "wheel", "touchstart"];
function canDraw() {
  try {
    const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}
function mountFlight() {
  const main = document.querySelector("main");
  const doors = Array.from(document.querySelectorAll("[data-fly]"));
  if (!main || doors.length === 0 || !canDraw()) return;
  const footer = document.querySelector("[data-site-footer]");
  let scene;
  let ready;
  let scrolled = 0;
  const leave = (place) => {
    ready.root.hidden = true;
    root.removeAttribute("data-view");
    main.inert = false;
    if (footer) footer.inert = false;
    const part = place === void 0 || place.id === "home" ? void 0 : document.getElementById(place.from);
    if (part) {
      const radio = document.querySelector(`input[type="radio"][aria-controls="${part.id}"]`);
      if (radio && !radio.checked) radio.click();
      goTo(document.getElementById(radio?.closest("section")?.id ?? "") ?? part, "instant");
    } else window.scrollTo({ top: scrolled, behavior: "instant" });
    const heading = (part ?? main).querySelector("h1, h2, h3");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };
  const enter = async (at) => {
    doors.forEach((door) => door.setAttribute("aria-busy", "true"));
    scene ??= import("./scene/index.js");
    try {
      const { createCockpit, PLACES } = await scene;
      if (!ready) {
        const small = window.matchMedia("(max-width: 55.99rem)").matches || (navigator.hardwareConcurrency ?? 8) <= 4;
        ready = await createCockpit(leave, small ? 30 : 56);
        document.body.append(ready.root);
      }
      if (at === void 0 && early && busy) return;
      const pressed = !early;
      early = false;
      scrolled = window.scrollY;
      ready.root.hidden = false;
      root.setAttribute("data-view", "scene");
      main.inert = true;
      if (footer) footer.inert = true;
      ready.open(PLACES.find(({ id }) => id === at));
      if (pressed) ready.root.querySelector("canvas")?.focus({ preventScroll: true });
    } catch (error) {
      scene = void 0;
      console.error("The scene did not open", error);
    } finally {
      doors.forEach((door) => door.removeAttribute("aria-busy"));
    }
  };
  let early = false;
  let busy = false;
  for (const door of doors) {
    door.hidden = false;
    door.addEventListener("click", () => {
      early = false;
      void enter();
    });
  }
  const back = window.history.state?.scene;
  if (typeof back === "string") {
    void enter(back);
    return;
  }
  const saving = navigator.connection?.saveData === true;
  if (prefersReducedMotion() || saving || window.location.hash !== "" || window.scrollY > 0) return;
  early = true;
  for (const kind of BUSY) window.addEventListener(kind, () => busy = true, { once: true, passive: true, capture: true });
  const begin = () => void enter();
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
}
export {
  mountFlight
};
