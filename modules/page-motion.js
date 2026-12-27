import { partInAddress } from "./address.js";
import { isPlace, projectAt, projectBetween, wentBack } from "./journey.js";
import { keepOpen, reopen } from "./keep-open.js";
import { placeNavMarker } from "./nav-marker.js";
import { nameWorld, warp, worldFor } from "./warp.js";
const root = document.documentElement;
const rule = document.head.appendChild(document.createElement("style"));
const followChoice = () => {
  const chosen = root.getAttribute("data-motion");
  rule.textContent = chosen === null ? "" : `@view-transition { navigation: ${chosen === "full" ? "auto" : "none"}; }`;
};
followChoice();
document.addEventListener("display-change", followChoice);
const [visit] = performance.getEntriesByType("navigation");
if (visit?.type === "back_forward" || visit?.type === "reload" || window.location.hash !== "") {
  const end = document.createElement("link");
  end.rel = "expect";
  end.href = "#page-end";
  end.setAttribute("blocking", "render");
  document.head.append(end);
}
keepOpen();
function seen(el) {
  if (!(el instanceof HTMLElement)) return false;
  const box = el.getBoundingClientRect();
  return box.width > 1 && box.bottom > 0 && box.top < window.innerHeight && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}
function standsFor(project) {
  if (projectAt(window.location.href) === project) {
    return [document.querySelector(".project-hero h1"), document.querySelector(".cover")];
  }
  for (const link of Array.from(document.querySelectorAll("main a[href]"))) {
    if (projectAt(link.href) !== project) continue;
    const place = link.closest(".ledger-row, .project, .onward a");
    const button = place?.id ? document.querySelector(`label:has([aria-controls="${place.id}"]) > span`) : null;
    const name = [place?.querySelector("h2, h3, strong") ?? null, button].find(seen);
    if (name) return [name, place?.querySelector(".ledger-picture, .project-picture") ?? null];
  }
  return [null, null];
}
function sheetShows() {
  return Array.from(document.querySelectorAll("dialog")).some((sheet) => sheet.checkVisibility());
}
async function carry(project, until) {
  if (project === void 0) return;
  const [title, picture] = standsFor(project);
  const named = [
    [title, "project-title"],
    [picture, "project-picture"]
  ];
  const used = [];
  for (const [el, name] of named) {
    if (!seen(el)) continue;
    el.style.setProperty("view-transition-name", name);
    used.push(el);
  }
  try {
    await until;
  } catch {
  }
  for (const el of used) el.style.removeProperty("view-transition-name");
}
function passClicks(trip) {
  const onClick = (event) => {
    if (event.target !== root) return;
    const aim = () => {
      const under = document.elementFromPoint(event.clientX, event.clientY);
      const { ctrlKey, metaKey, shiftKey } = event;
      under?.closest("a, button, label, summary")?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey, metaKey, shiftKey }));
    };
    trip.skipTransition();
    trip.finished.then(aim, aim);
  };
  const done = () => root.removeEventListener("click", onClick, true);
  root.addEventListener("click", onClick, true);
  trip.finished.then(done, done);
}
function isJump(kind, from, to) {
  return kind === "push" && isPlace(from) && isPlace(to);
}
function worldHere(project) {
  const own = Array.from(document.querySelectorAll(`[data-world="${project ?? ""}"]`)).find(seen);
  return own ?? worldFor(partInAddress() ?? document.querySelector("main"));
}
function stepsOf(activation) {
  return activation?.navigationType === "traverse" ? activation.entry.index - (activation.from?.index ?? 0) : 0;
}
window.addEventListener("pageswap", (event) => {
  const to = event.activation?.entry?.url;
  if (!event.viewTransition || !to) return;
  if (sheetShows()) {
    const back = () => root.removeAttribute("data-under-sheet");
    root.setAttribute("data-under-sheet", "");
    event.viewTransition.finished.then(back, back);
    return;
  }
  const project = projectBetween({ from: window.location.href, to, steps: stepsOf(event.activation) });
  if (isJump(event.activation?.navigationType, window.location.href, to)) {
    root.setAttribute("data-jump", "");
    const unname = nameWorld(Array.from(document.querySelectorAll(`[data-world="${project ?? ""}"]`)).find(seen));
    const done = () => {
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
  root.setAttribute("data-arrived", "");
  const activation = window.navigation?.activation;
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
  const next = document.querySelector(".onward-next");
  const nextIsWhereYouWere = next !== null && projectAt(next.href) !== void 0 && projectAt(next.href) === projectAt(from);
  const back = wentBack({ from, to, steps, nextIsWhereYouWere });
  event.viewTransition.types?.add(back ? "back" : "forward");
  void carry(projectBetween({ from, to, steps }), event.viewTransition.finished);
});
window.addEventListener("pageshow", () => requestAnimationFrame(() => root.setAttribute("data-settled", "")));
