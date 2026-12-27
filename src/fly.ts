import { goTo } from "./address.js";
import { prefersReducedMotion } from "./display.js";
import type { Place } from "./scene/places.js";

/**
 * The door between the home page and the 3D scene (src/scene/).
 *
 * The page is always there first, and whole. The scene is a download of its own
 * that starts when the page is readable, and it opens by itself only for
 * somebody who has not begun to read, on a device that can draw it, who has not
 * asked for less motion or less data. Everybody else gets a button. Either way
 * the other view is one press away.
 */
const root = document.documentElement;

/** The parts of a visit after which the scene no longer opens by itself. */
const BUSY = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

function canDraw(): boolean {
  try {
    const context = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: false });
    context?.getExtension("WEBGL_lose_context")?.loseContext();
    return context !== null;
  } catch {
    return false;
  }
}

interface Connection {
  readonly connection?: { readonly saveData?: boolean };
}

export function mountFlight(): void {
  const main = document.querySelector<HTMLElement>("main");
  const doors = Array.from(document.querySelectorAll<HTMLButtonElement>("[data-fly]"));
  if (!main || doors.length === 0 || !canDraw()) return;
  const footer = document.querySelector<HTMLElement>("[data-site-footer]");
  let scene: Promise<typeof import("./scene/index.js")> | undefined;
  let ready: Awaited<ReturnType<typeof import("./scene/index.js").createCockpit>> | undefined;
  let scrolled = 0;

  const leave = (place: Place | undefined): void => {
    ready!.root.hidden = true;
    root.removeAttribute("data-view");
    main.inert = false;
    if (footer) footer.inert = false;
    const part = place === undefined || place.id === "home" ? undefined : document.getElementById(place.from);
    if (part) {
      const radio = document.querySelector<HTMLInputElement>(`input[type="radio"][aria-controls="${part.id}"]`);
      if (radio && !radio.checked) radio.click();
      goTo(document.getElementById(radio?.closest("section")?.id ?? "") ?? part, "instant");
    } else window.scrollTo({ top: scrolled, behavior: "instant" });
    const heading = (part ?? main).querySelector<HTMLElement>("h1, h2, h3");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  const enter = async (at?: string): Promise<void> => {
    doors.forEach((door) => door.setAttribute("aria-busy", "true"));
    scene ??= import("./scene/index.js");
    try {
      const { createCockpit, PLACES } = await scene;
      if (!ready) {
        const small = window.matchMedia("(max-width: 55.99rem)").matches || (navigator.hardwareConcurrency ?? 8) <= 4;
        ready = await createCockpit(leave, small ? 30 : 56);
        document.body.append(ready.root);
      }
      if (at === undefined && early && busy) return;
      const pressed = !early;
      early = false;
      scrolled = window.scrollY;
      ready.root.hidden = false;
      root.setAttribute("data-view", "scene");
      main.inert = true;
      if (footer) footer.inert = true;
      ready.open(PLACES.find(({ id }) => id === at));
      // The page has just been put away, and the button that was pressed with it.
      if (pressed) ready.root.querySelector<HTMLElement>("canvas")?.focus({ preventScroll: true });
    } catch (error) {
      scene = undefined;
      console.error("The scene did not open", error);
    } finally {
      doors.forEach((door) => door.removeAttribute("aria-busy"));
    }
  };

  /** Opening by itself, which stops as soon as the visitor does something with the page. */
  let early = false;
  let busy = false;
  for (const door of doors) {
    door.hidden = false;
    door.addEventListener("click", () => {
      early = false;
      void enter();
    });
  }

  const back: unknown = window.history.state?.scene;
  if (typeof back === "string") {
    void enter(back);
    return;
  }
  const saving = (navigator as Connection).connection?.saveData === true;
  if (prefersReducedMotion() || saving || window.location.hash !== "" || window.scrollY > 0) return;
  early = true;
  for (const kind of BUSY) window.addEventListener(kind, () => (busy = true), { once: true, passive: true, capture: true });
  const begin = (): void => void enter();
  if (document.readyState === "complete") begin();
  else window.addEventListener("load", begin, { once: true });
}
