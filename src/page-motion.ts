/**
 * Moving from page to page.
 *
 * The browser does the work: the stylesheet hands it both pages
 * (`@view-transition`) and it crosses from one to the other. This adds what a
 * stylesheet cannot know: which way you went, and which heading and picture on
 * one page are the same project on the other, so they travel with you.
 *
 * It is a classic script in the head (tools/page-shell.mjs), because
 * `pagereveal` fires before the first paint and a module would miss it.
 * Without it, or in a browser that has no page transitions, a link is a link.
 *
 * A link from one place to another is a jump through hyperspace (src/warp.ts).
 * Back and forward are the short step they were, with the name and the picture.
 */
import { partInAddress } from "./address.js";
import { isPlace, projectAt, projectBetween, wentBack } from "./journey.js";
import { keepOpen, reopen } from "./keep-open.js";
import { placeNavMarker } from "./nav-marker.js";
import { nameWorld, warp, worldFor } from "./warp.js";

/** The part of the Navigation API this reads. TypeScript's DOM types stop short of it. */
interface WithNavigation {
  readonly navigation?: { readonly activation: NavigationActivation | null };
}

const root = document.documentElement;

/*
 * The visitor's own choice beats the system setting. The last @view-transition
 * rule wins, so this one is written after the stylesheet's.
 */
const rule = document.head.appendChild(document.createElement("style"));
const followChoice = (): void => {
  const chosen = root.getAttribute("data-motion");
  rule.textContent = chosen === null ? "" : `@view-transition { navigation: ${chosen === "full" ? "auto" : "none"}; }`;
};
followChoice();
document.addEventListener("display-change", followChoice);

/*
 * Going back lands where you were, and a link to a part of a page lands on that
 * part. Both can be far down the page, and the browser goes there once the page
 * is that long, so its first frame waits for the end: without this it shows the
 * top and then jumps.
 */
const [visit] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
if (visit?.type === "back_forward" || visit?.type === "reload" || window.location.hash !== "") {
  const end = document.createElement("link");
  end.rel = "expect";
  end.href = "#page-end";
  end.setAttribute("blocking", "render");
  document.head.append(end);
}

keepOpen();

/** On the screen: not in a closed panel, and not a heading that is there for a screen reader only. */
function seen(el: Element | null): el is HTMLElement {
  if (!(el instanceof HTMLElement)) return false;
  const box = el.getBoundingClientRect();
  return (
    box.width > 1 &&
    box.bottom > 0 &&
    box.top < window.innerHeight &&
    el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  );
}

/** What stands for a project on this page: its name, and its picture. */
function standsFor(project: string): readonly [Element | null, Element | null] {
  if (projectAt(window.location.href) === project) {
    return [document.querySelector(".project-hero h1"), document.querySelector(".cover")];
  }
  for (const link of Array.from(document.querySelectorAll<HTMLAnchorElement>("main a[href]"))) {
    if (projectAt(link.href) !== project) continue;
    const place = link.closest(".ledger-row, .project, .onward a");
    // On a phone the button that opened a project carries its name.
    const button = place?.id ? document.querySelector(`label:has([aria-controls="${place.id}"]) > span`) : null;
    const name = [place?.querySelector("h2, h3, strong") ?? null, button].find(seen);
    if (name) return [name, place?.querySelector(".ledger-picture, .project-picture") ?? null];
  }
  return [null, null];
}

/** A sheet is open, or still sliding away after the tap that chose the link. */
function sheetShows(): boolean {
  return Array.from(document.querySelectorAll("dialog")).some((sheet) => sheet.checkVisibility());
}

/** Name the pair for this one trip. A name can only be used once on a page. */
async function carry(project: string | undefined, until: Promise<unknown>): Promise<void> {
  if (project === undefined) return;
  const [title, picture] = standsFor(project);
  const named = [
    [title, "project-title"],
    [picture, "project-picture"],
  ] as const;
  const used: HTMLElement[] = [];
  for (const [el, name] of named) {
    if (!seen(el)) continue;
    el.style.setProperty("view-transition-name", name);
    used.push(el);
  }
  try {
    await until;
  } catch {
    // The transition was skipped: the page simply changed.
  }
  for (const el of used) el.style.removeProperty("view-transition-name");
}

/**
 * While the pages change, the browser shows pictures of them, and a picture
 * takes no clicks. So a click ends the trip, and then goes where it was aimed.
 */
function passClicks(trip: ViewTransition): void {
  const onClick = (event: MouseEvent): void => {
    if (event.target !== root) return;
    const aim = (): void => {
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const { ctrlKey, metaKey, shiftKey } = event;
      under?.closest("a, button, label, summary")
        ?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }));
    };
    trip.skipTransition();
    trip.finished.then(aim, aim);
  };
  const done = (): void => root.removeEventListener("click", onClick, true);
  root.addEventListener("click", onClick, true);
  trip.finished.then(done, done);
}

/** A link from one place on the star map to another is a jump. Back and forward are steps, and stay short. */
function isJump(kind: string | undefined, from: string, to: string): boolean {
  return kind === "push" && isPlace(from) && isPlace(to);
}

/** The drawing of a project's planet that is on the screen, or of the part this page opens on. */
function worldHere(project: string | undefined): HTMLElement | undefined {
  const own = Array.from(document.querySelectorAll<HTMLElement>(`[data-world="${project ?? ""}"]`)).find(seen);
  return own ?? worldFor(partInAddress() ?? document.querySelector("main"));
}

/** How far the browser's own history moved, or 0 when a link was followed. */
function stepsOf(activation: NavigationActivation | null | undefined): number {
  return activation?.navigationType === "traverse" ? activation.entry.index - (activation.from?.index ?? 0) : 0;
}

window.addEventListener("pageswap", (event) => {
  const to = event.activation?.entry?.url;
  if (!event.viewTransition || !to) return;
  // What has a name is drawn above everything else, so nothing gets one from
  // under a sheet: the page leaves as one picture, sheet and all.
  if (sheetShows()) {
    const back = (): void => root.removeAttribute("data-under-sheet");
    root.setAttribute("data-under-sheet", "");
    event.viewTransition.finished.then(back, back);
    return;
  }
  const project = projectBetween({ from: window.location.href, to, steps: stepsOf(event.activation) });
  if (isJump(event.activation?.navigationType, window.location.href, to)) {
    // The planet you picked comes along, and nothing else does.
    root.setAttribute("data-jump", "");
    const unname = nameWorld(Array.from(document.querySelectorAll<HTMLElement>(`[data-world="${project ?? ""}"]`)).find(seen));
    const done = (): void => {
      unname();
      root.removeAttribute("data-jump");
    };
    event.viewTransition.finished.then(done, done);
    return;
  }
  void carry(project, event.viewTransition.finished);
});

window.addEventListener("pagereveal", (event) => {
  reopen();
  placeNavMarker();
  if (!event.viewTransition) return;
  passClicks(event.viewTransition);
  // The words are already moving with the page: they do not also arrive.
  root.setAttribute("data-arrived", "");

  const activation = (window as WithNavigation).navigation?.activation;
  // Safari gets to the part the link named only after the trip.
  if (activation?.navigationType === "push") partInAddress()?.scrollIntoView({ block: "start", behavior: "instant" });
  const from = activation?.from?.url ?? document.referrer;
  if (!from) return;
  const to = window.location.href;
  if (isJump(activation?.navigationType, from, to)) {
    const unname = nameWorld(worldHere(projectBetween({ from, to, steps: 0 })));
    event.viewTransition.finished.then(unname, unname);
    warp(event.viewTransition);
    return;
  }
  const steps = stepsOf(activation);
  const next = document.querySelector<HTMLAnchorElement>(".onward-next");
  const nextIsWhereYouWere =
    next !== null && projectAt(next.href) !== undefined && projectAt(next.href) === projectAt(from);
  const back = wentBack({ from, to, steps, nextIsWhereYouWere });
  (event.viewTransition.types as unknown as Set<string> | undefined)?.add(back ? "back" : "forward");
  void carry(projectBetween({ from, to, steps }), event.viewTransition.finished);
});

/*
 * Scrolling to a heading is smooth, but only once the page is here: a link to
 * a part of another page has to open on it, not slide down to it (the rule is
 * `html[data-settled]` in css/styles.css).
 */
window.addEventListener("pageshow", () => requestAnimationFrame(() => root.setAttribute("data-settled", "")));
