import { goTo, partInAddress } from "./address.js";
import { reopen } from "./keep-open.js";
import { whenNear } from "./near.js";
import { placesOf, settleRows } from "./slide.js";
const CONTROLS = 'input[type="radio"][aria-controls]';
const UNTIL_FOUND = "until-found";
const LEFT_MS = 800;
function radiosOf(root) {
  return Array.from(root.querySelectorAll(CONTROLS));
}
function panelOf(radio) {
  return document.getElementById(radio?.getAttribute("aria-controls") ?? "");
}
function isGone(panel) {
  return panel?.hasAttribute("hidden") === true && panel.getAttribute("hidden") !== UNTIL_FOUND;
}
function bringBack(panel) {
  if (panel?.getAttribute("hidden") === UNTIL_FOUND) panel.removeAttribute("hidden");
}
function radioFor(target) {
  const radios = radiosOf(document);
  for (let el = target; el; el = el.parentElement) {
    const id = el.id;
    const radio = id ? radios.find((one) => one.getAttribute("aria-controls") === id) : void 0;
    if (radio) return radio;
  }
  return void 0;
}
function choose(radio) {
  if (radio.checked) return;
  radio.checked = true;
  radio.dispatchEvent(new Event("change", { bubbles: true }));
}
function openPanelOf(target) {
  const radio = radioFor(target);
  if (!radio || isGone(panelOf(radio))) return false;
  choose(radio);
  return true;
}
let quiet = false;
function quietly(act) {
  quiet = true;
  act();
  quiet = false;
}
function followAddress(arriving = false) {
  const target = partInAddress();
  if (!target) return;
  const settled = (then) => void requestAnimationFrame(() => requestAnimationFrame(then));
  if (!arriving) {
    if (openPanelOf(target)) settled(() => goTo(target, "auto"));
    return;
  }
  const panel = panelOf(radioFor(target));
  panel?.style.setProperty("transition", "none");
  quietly(() => {
    if (openPanelOf(target)) goTo(target, "instant");
  });
  settled(() => panel?.style.removeProperty("transition"));
}
function mountPicker(root) {
  const radios = radiosOf(root);
  const panels = radios.map(panelOf);
  const rows = radios.map((radio) => radio.closest("label")).filter((label) => label !== null);
  const forms = panels.some((panel) => panel instanceof HTMLFormElement);
  const under = forms ? Array.from(root.querySelectorAll("[data-turnstile], .contact-list")) : [];
  const moving = [...rows, ...under];
  const sky = root.querySelector("[data-sky]");
  const box = root.querySelector(":scope > .panels");
  const cell = () => box && getComputedStyle(box).display !== "contents" ? box : null;
  const openIndex = () => radios.findIndex((radio) => radio.checked);
  let open = openIndex();
  let places = placesOf(moving, root);
  const remember = () => {
    open = openIndex();
    places = placesOf(moving, root);
  };
  const place = () => {
    const now = openIndex();
    panels.forEach((panel, index) => panel?.style.setProperty("--side", index < now ? "-1" : "1"));
  };
  let gone = "";
  const followFilter = () => {
    putAway();
    const now = panels.map(isGone).join();
    if (now === gone) return;
    gone = now;
    rows.forEach((row, index) => {
      row.hidden = isGone(panels[index]);
    });
    if (isGone(panels[openIndex()])) {
      const next = radios.find((_, index) => !isGone(panels[index]));
      if (next) quietly(() => choose(next));
    }
    remember();
  };
  const findable = !forms && "onbeforematch" in root && CSS.supports("selector(:has(*))");
  let later = 0;
  const putAway = (after = LEFT_MS) => {
    if (!findable) return;
    window.clearTimeout(later);
    later = window.setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = openIndex();
      panels.forEach((panel, index) => {
        if (index !== now && !panel?.hasAttribute("hidden")) panel?.setAttribute("hidden", UNTIL_FOUND);
      });
    })), after);
  };
  const measure = () => {
    panels.forEach(bringBack);
    putAway(0);
  };
  place();
  root.addEventListener("change", (event) => {
    if (!(event.target instanceof HTMLInputElement) || !radios.includes(event.target)) return;
    place();
    putAway();
    if (!quiet) settleRows({ rows: moving, box: root, before: places, chosen: openIndex(), panels, was: forms ? -1 : open, cell: cell(), sky });
    remember();
  });
  let width = 0;
  new ResizeObserver(() => {
    remember();
    if (root.offsetWidth === width) return;
    width = root.offsetWidth;
    measure();
  }).observe(root);
  document.addEventListener("display-change", measure);
  if (findable) {
    whenNear(root, "800px 0px", () => root.querySelectorAll("img").forEach((img) => img.loading = "eager"));
  }
  const filtered = panels.filter((panel) => panel?.hasAttribute("data-filter-item") ?? false);
  if (filtered.length > 0) {
    const watch = new MutationObserver(followFilter);
    for (const panel of filtered) watch.observe(panel, { attributes: true, attributeFilter: ["hidden"] });
    followFilter();
  }
}
function mountPickers() {
  document.documentElement.style.overflowAnchor = "none";
  document.body.style.overflowAnchor = "none";
  document.addEventListener("change", (event) => {
    if (event.target instanceof HTMLInputElement && event.target.matches(CONTROLS)) bringBack(panelOf(event.target));
  }, true);
  document.addEventListener("beforematch", (event) => {
    if (event.target instanceof Element) openPanelOf(event.target);
  });
  const wasHere = reopen();
  document.querySelectorAll("[data-picker]").forEach(mountPicker);
  if (!wasHere) followAddress(true);
  window.addEventListener("hashchange", () => followAddress());
  document.addEventListener("click", (event) => {
    const link = event.target instanceof Element ? event.target.closest('a[href*="#"]') : null;
    if (link?.hash && link.hash === window.location.hash && link.pathname === window.location.pathname) followAddress();
  });
}
export {
  choose,
  mountPickers,
  openPanelOf
};
