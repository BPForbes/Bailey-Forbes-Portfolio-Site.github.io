import { isGuestId } from "./apps.js";
import { GUEST_SELECT_EVENT } from "./guestWindow.js";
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
function switchLabel(build) {
  return build === "develop" ? "Switch to released" : "Switch to in development";
}
function mountBuildSwitches() {
  document.querySelectorAll("[data-build-switch]").forEach(mountBuildSwitch);
}
function mountBuildSwitch(root) {
  const button = root.querySelector("[data-build-switch-button]");
  if (button === null) {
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
    button.textContent = switchLabel(build);
    if (status !== null) {
      status.textContent = statuses[build];
    }
    document.documentElement.dataset.build = build;
    for (const panel of panels) {
      panel.hidden = panel.dataset.buildPanel !== build;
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
  button.addEventListener("click", () => {
    const next = current === "develop" ? "released" : "develop";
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
  searchForBuild,
  switchLabel
};
