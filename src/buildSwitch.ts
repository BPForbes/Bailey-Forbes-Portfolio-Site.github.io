import { isGuestId } from "./apps.js";
import type { GuestId } from "./apps.js";
import { GUEST_SELECT_EVENT } from "./guestWindow.js";

/**
 * The released / in-development switch at the top of a project page.
 *
 * One button, in one place, whose label says what pressing it does:
 * "Switch to in development" while the page shows the released build, and
 * "Switch to released" while it shows the development build. Each press
 * swaps every `[data-build-panel]` on the page (the timeline, for instance)
 * and reloads the live lab with the matching guest.
 *
 * The choice is part of the address (`?build=develop`), pushed to history, so
 * Back and Forward move between the two views and a shared link opens the same
 * one. Without scripting the switch stays hidden and the released panels show.
 *
 *   <div data-build-switch data-lab="live-lab-window"
 *        data-guest-released="flinstone" data-guest-develop="flinstone-develop"
 *        data-status-released="…" data-status-develop="…" hidden>
 *     <button type="button" data-build-switch-button>Switch to in development</button>
 *     <p data-build-switch-status aria-live="polite">…</p>
 *   </div>
 */
export type Build = "released" | "develop";

const PARAM = "build";

export function buildFromSearch(search: string): Build {
  return new URLSearchParams(search).get(PARAM) === "develop" ? "develop" : "released";
}

export function searchForBuild(search: string, build: Build): string {
  const params = new URLSearchParams(search);
  if (build === "develop") {
    params.set(PARAM, "develop");
  } else {
    params.delete(PARAM);
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

export function switchLabel(build: Build): string {
  return build === "develop" ? "Switch to released" : "Switch to in development";
}

/**
 * Mount every build switch. Call before `mountGuestWindows`, so a page opened
 * at `?build=develop` loads the development lab first rather than loading the
 * released one and then replacing it.
 */
export function mountBuildSwitches(): void {
  document.querySelectorAll<HTMLElement>("[data-build-switch]").forEach(mountBuildSwitch);
}

function mountBuildSwitch(root: HTMLElement): void {
  const button = root.querySelector<HTMLButtonElement>("[data-build-switch-button]");
  if (button === null) {
    return;
  }
  const status = root.querySelector<HTMLElement>("[data-build-switch-status]");
  const labId = root.dataset.lab ?? "";
  const lab = labId === "" ? null : document.getElementById(labId);
  const guests: Record<Build, GuestId | undefined> = {
    released: guestAttribute(root.dataset.guestReleased),
    develop: guestAttribute(root.dataset.guestDevelop),
  };
  const statuses: Record<Build, string> = {
    released: root.dataset.statusReleased ?? "",
    develop: root.dataset.statusDevelop ?? "",
  };
  const panels = Array.from(document.querySelectorAll<HTMLElement>("[data-build-panel]"));

  let current = buildFromSearch(window.location.search);

  const apply = (build: Build, reloadLab: boolean): void => {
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
    if (lab === null || guest === undefined) {
      return;
    }
    if (reloadLab) {
      lab.dispatchEvent(new CustomEvent(GUEST_SELECT_EVENT, { detail: { id: guest } }));
    } else {
      // Before the lab mounts: start it on the right guest.
      lab.setAttribute("data-guest", guest);
    }
  };

  button.addEventListener("click", () => {
    const next: Build = current === "develop" ? "released" : "develop";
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

function guestAttribute(value: string | undefined): GuestId | undefined {
  return value !== undefined && isGuestId(value) ? value : undefined;
}
