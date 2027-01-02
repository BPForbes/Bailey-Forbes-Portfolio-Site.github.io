import { isGuestId } from "./apps.js";
import { prefersReducedMotion } from "./display.js";
import { GUEST_SELECT_EVENT } from "./guestWindow.js";
import { SLIDE } from "./slide.js";
const PARAM = "build";
function buildFromSearch(search) {
  return new URLSearchParams(search).get(PARAM) === "develop" ? "develop" : "released";
}
function searchForBuild(search, build) {
  const params = new URLSearchParams(search);
  if (build === "develop") {
    params.set(PARAM, "develop");
  } else {
    params.delete(PARAM);
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}
function mountBuildSwitches() {
  document.querySelectorAll("[data-build-switch]").forEach(mountBuildSwitch);
}
function mountBuildSwitch(root) {
  const radios = Array.from(root.querySelectorAll('input[type="radio"]'));
  if (radios.length === 0) {
    return;
  }
  const status = root.querySelector("[data-build-switch-status]");
  const labId = root.dataset.lab ?? "";
  const lab = labId === "" ? null : document.getElementById(labId);
  const guests = {
    released: guestAttribute(root.dataset.guestReleased),
    develop: guestAttribute(root.dataset.guestDevelop)
  };
  const statuses = {
    released: root.dataset.statusReleased ?? "",
    develop: root.dataset.statusDevelop ?? ""
  };
  const panels = Array.from(document.querySelectorAll("[data-build-panel]"));
  let current = buildFromSearch(window.location.search);
  const apply = (build, reloadLab) => {
    current = build;
    for (const radio of radios) {
      radio.checked = radio.value === build;
    }
    if (status !== null) {
      status.textContent = statuses[build];
    }
    document.documentElement.dataset.build = build;
    for (const panel of panels) {
      const opens = panel.hidden && panel.dataset.buildPanel === build;
      panel.hidden = panel.dataset.buildPanel !== build;
      if (opens && reloadLab && !prefersReducedMotion()) {
        panel.animate([{ opacity: 0 }, { opacity: 1 }], SLIDE);
      }
    }
    const guest = guests[build];
    if (lab === null || guest === void 0) {
      return;
    }
    if (reloadLab) {
      lab.dispatchEvent(new CustomEvent(GUEST_SELECT_EVENT, { detail: { id: guest } }));
    } else {
      lab.setAttribute("data-guest", guest);
    }
  };
  root.addEventListener("change", () => {
    const next = radios.find((radio) => radio.checked)?.value === "develop" ? "develop" : "released";
    const url = `${window.location.pathname}${searchForBuild(window.location.search, next)}${window.location.hash}`;
    window.history.pushState({ build: next }, "", url);
    apply(next, true);
  });
  window.addEventListener("popstate", () => {
    const build = buildFromSearch(window.location.search);
    if (build !== current) {
      apply(build, true);
    }
  });
  apply(current, false);
  root.hidden = false;
}
function guestAttribute(value) {
  return value !== void 0 && isGuestId(value) ? value : void 0;
}
export {
  buildFromSearch,
  mountBuildSwitches,
  searchForBuild
};
