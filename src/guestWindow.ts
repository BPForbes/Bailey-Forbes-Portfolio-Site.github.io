import {
  GUEST_ORDER,
  GUESTS,
  isGuestId,
  isGuestReadyMessage,
  isLiveGuest,
} from "./apps.js";
import type { GuestApp, GuestId, LiveGuest } from "./apps.js";
import { icon } from "./icons.js";
import { whenNear } from "./near.js";

/**
 * The live-lab window.
 *
 * DESIGN.md R20 requires the states to be real, and R19 requires the messages
 * to be true. A cross-origin guest gives us exactly three honest signals:
 *
 *   1. the guest posts its `ready` handshake  -> attached, it is talking to us;
 *   2. the iframe fires `load` but never shakes hands -> loaded, but we cannot
 *      confirm it is running. We say that rather than claiming success;
 *   3. neither happens inside ATTACH_TIMEOUT_MS -> could not attach, with a
 *      retry and a way out to the guest's own origin.
 *
 * We never show a completion percentage and never flip to "Live" on a timer.
 */
const ATTACH_TIMEOUT_MS = 12000;

/**
 * A lab is a whole program, and a write-up can be read without it, so it starts
 * when the visitor is half a window away rather than when the page opens.
 */
const NEAR = "50% 0px";

/**
 * A lab focuses its own screen as it boots, and a browser scrolls to whatever
 * takes the focus, so opening a write-up used to land the reader at the lab.
 * Chrome and Edge do not let a frame do that once it is asked not to, and
 * Safari never did. For the rest, keepPlace() below puts the page back.
 */
const NO_STOLEN_FOCUS = "focus-without-user-activation 'none'";
/** How long after it is ready a lab may still be focusing itself. */
const SETTLES_MS = 1000;

/** Keep the page where the visitor left it while `frame` boots. Returns the way to stop. */
function keepPlace(frame: HTMLIFrameElement): () => void {
  let place = window.scrollY;
  const hold = (): void => {
    if (document.activeElement !== frame) {
      place = window.scrollY;
      return;
    }
    frame.blur();
    window.scrollTo({ top: place, behavior: "instant" });
  };
  window.addEventListener("scroll", hold, { passive: true });
  return () => window.removeEventListener("scroll", hold);
}

type StatusTone = "live" | "wait" | "error" | "off";

function isExpanded(shell: HTMLElement): boolean {
  return document.fullscreenElement === shell || shell.classList.contains("is-overlay");
}

/** Dispatched on a `[data-guest-window]` mount, with `detail.id`, to load another guest. */
export const GUEST_SELECT_EVENT = "guest:select";

export function mountGuestWindows(): void {
  document.querySelectorAll<HTMLElement>("[data-guest-window]").forEach((mount) => {
    createGuestWindow(mount);
  });
}

function createGuestWindow(mount: HTMLElement): void {
  const requested = mount.getAttribute("data-guest") ?? "qpu";
  const initialId: GuestId = isGuestId(requested) ? requested : "qpu";
  let currentId: GuestId = initialId;
  let attachTimer = 0;
  let guestReady = false;
  let frameLoaded = false;
  let near = false;
  let letGo = (): void => {};

  const shell = document.createElement("article");
  shell.className = "guest-window";
  shell.innerHTML = `
    <header class="guest-titlebar">
      <div class="guest-heading">
        <h3 class="guest-title" data-guest-title>QPU</h3>
        <p class="guest-subtitle" data-guest-subtitle>Circuit workbench</p>
      </div>
      <p class="guest-status" data-guest-status data-tone="wait" role="status">Connecting…</p>
      <div class="guest-title-actions">
        <button type="button" class="guest-btn" data-guest-retry hidden>${icon("rotate-right")}Reload the lab</button>
        <button type="button" class="guest-btn" data-guest-fullscreen>${icon("expand")}Fullscreen</button>
        <button type="button" class="guest-btn" data-guest-restore hidden>${icon("compress")}Exit fullscreen</button>
        <button type="button" class="guest-btn" data-guest-min>${icon("compress")}Minimize</button>
      </div>
    </header>
    <nav class="guest-dock" data-guest-dock aria-label="Choose a lab"></nav>
    <div class="guest-stage" data-guest-stage>
      <iframe
        class="guest-frame"
        data-guest-frame
        title="QPU workbench"
        allow="fullscreen; clipboard-write"
        referrerpolicy="strict-origin-when-cross-origin"
        hidden
      ></iframe>
      <div class="guest-panel guest-offline" data-guest-offline hidden>
        <p class="guest-panel-label">Not attached</p>
        <h3 data-guest-offline-title>Nothing to run here yet</h3>
        <p data-guest-offline-note></p>
        <div class="guest-panel-actions">
          <a class="btn btn-ghost" data-guest-offline-repo href="#">${icon("github")}<span data-guest-offline-repo-text>Repository</span></a>
        </div>
      </div>
      <div class="guest-panel guest-error" data-guest-error hidden>
        <p class="guest-panel-label">Could not attach</p>
        <h3 data-guest-error-title>The lab did not respond</h3>
        <p data-guest-error-note></p>
        <div class="guest-panel-actions">
          <button type="button" class="btn btn-primary" data-guest-error-retry>${icon("play")}Try attaching again</button>
          <a class="btn btn-ghost" data-guest-error-open href="#" target="_blank" rel="noopener">
            ${icon("arrow-up-right-from-square")}<span data-guest-error-open-text>Open the lab in a new tab</span>
          </a>
        </div>
      </div>
      <div class="guest-panel guest-boot" data-guest-boot hidden>
        <p data-guest-boot-text>Connecting…</p>
      </div>
    </div>
    <div class="guest-restore-bar" data-guest-restore-bar hidden>
      <span data-guest-restore-text>The lab is minimized.</span>
      <button type="button" class="guest-btn" data-guest-show>${icon("expand")}Show the lab</button>
    </div>
  `;

  mount.replaceChildren(shell);

  const titleEl = mustQuery(shell, "[data-guest-title]");
  const subtitleEl = mustQuery(shell, "[data-guest-subtitle]");
  const statusEl = mustQuery(shell, "[data-guest-status]");
  const dockEl = mustQuery(shell, "[data-guest-dock]");
  const stageEl = mustQuery(shell, "[data-guest-stage]");
  const iframe = mustQuery(shell, "[data-guest-frame]", HTMLIFrameElement);
  const offlineEl = mustQuery(shell, "[data-guest-offline]");
  const offlineTitleEl = mustQuery(shell, "[data-guest-offline-title]");
  const offlineNoteEl = mustQuery(shell, "[data-guest-offline-note]");
  const offlineRepoEl = mustQuery(shell, "[data-guest-offline-repo]", HTMLAnchorElement);
  const offlineRepoTextEl = mustQuery(shell, "[data-guest-offline-repo-text]");
  const errorEl = mustQuery(shell, "[data-guest-error]");
  const errorTitleEl = mustQuery(shell, "[data-guest-error-title]");
  const errorNoteEl = mustQuery(shell, "[data-guest-error-note]");
  const errorRetryEl = mustQuery(shell, "[data-guest-error-retry]", HTMLButtonElement);
  const errorOpenEl = mustQuery(shell, "[data-guest-error-open]", HTMLAnchorElement);
  const errorOpenTextEl = mustQuery(shell, "[data-guest-error-open-text]");
  const bootEl = mustQuery(shell, "[data-guest-boot]");
  const bootTextEl = mustQuery(shell, "[data-guest-boot-text]");
  const retryBtn = mustQuery(shell, "[data-guest-retry]", HTMLButtonElement);
  const fullscreenBtn = mustQuery(shell, "[data-guest-fullscreen]", HTMLButtonElement);
  const restoreBtn = mustQuery(shell, "[data-guest-restore]", HTMLButtonElement);
  const minBtn = mustQuery(shell, "[data-guest-min]", HTMLButtonElement);
  const restoreBar = mustQuery(shell, "[data-guest-restore-bar]");
  const restoreText = mustQuery(shell, "[data-guest-restore-text]");
  const showBtn = mustQuery(shell, "[data-guest-show]", HTMLButtonElement);

  const dockButtons = new Map<GuestId, HTMLButtonElement>();
  const solo = mount.hasAttribute("data-guest-solo");

  shell.setAttribute("aria-label", `${GUESTS[initialId].name} live lab`);

  if (solo) {
    dockEl.hidden = true;
  } else {
    for (const id of GUEST_ORDER) {
      const guest = GUESTS[id];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "guest-dock-btn";
      button.dataset.guestId = id;
      button.setAttribute("aria-pressed", "false");

      const name = document.createElement("span");
      name.textContent = guest.name;
      button.appendChild(name);

      if (isLiveGuest(guest)) {
        const live = document.createElement("span");
        live.className = "guest-live-dot";
        live.setAttribute("aria-hidden", "true");
        button.appendChild(live);
        // The dot repeats what the word says; the word is what carries it.
        const runnable = document.createElement("span");
        runnable.className = "visually-hidden";
        runnable.textContent = " (runnable)";
        button.appendChild(runnable);
      }

      button.addEventListener("click", () => {
        setGuest(id);
      });

      dockEl.appendChild(button);
      dockButtons.set(id, button);
    }
  }

  const STATUS_ICON = {
    live: "circle-check",
    wait: "circle-notch",
    error: "circle-exclamation",
    off: "circle-notch",
  } as const;

  function setStatus(text: string, tone: StatusTone): void {
    // The glyph repeats what the word says; the word is what carries it (R25).
    statusEl.innerHTML = `${icon(STATUS_ICON[tone])}<span>${text}</span>`;
    statusEl.dataset.tone = tone;
  }

  function rememberSlot(): void {
    const height = Math.round(shell.getBoundingClientRect().height);
    if (height > 0) {
      mount.style.minHeight = `${height}px`;
    }
  }

  function forgetSlot(): void {
    if (!isExpanded(shell) && !shell.classList.contains("is-minimized")) {
      mount.style.minHeight = "";
    }
  }

  function syncChrome(): void {
    const expanded = isExpanded(shell);
    const used = document.activeElement;
    fullscreenBtn.hidden = expanded;
    restoreBtn.hidden = !expanded;
    // One button stands in for the other, and takes the focus with the place.
    if (expanded && used === fullscreenBtn) restoreBtn.focus();
    else if (!expanded && used === restoreBtn) fullscreenBtn.focus();
    shell.classList.toggle("is-expanded", expanded);
    document.body.classList.toggle("guest-overlay-open", shell.classList.contains("is-overlay"));
  }

  async function enterExpanded(): Promise<void> {
    showStage();
    rememberSlot();

    if (document.fullscreenElement === shell) {
      syncChrome();
      return;
    }

    try {
      await shell.requestFullscreen();
    } catch {
      shell.classList.add("is-overlay");
    }

    syncChrome();
  }

  async function exitExpanded(): Promise<void> {
    if (document.fullscreenElement === shell) {
      try {
        await document.exitFullscreen();
      } catch {
        // Overlay fallback still needs a local restore.
      }
    }

    shell.classList.remove("is-overlay");
    syncChrome();
    forgetSlot();
  }

  function clearAttachTimer(): void {
    window.clearTimeout(attachTimer);
    attachTimer = 0;
  }

  /** Nothing arrived in time: say so, and offer both ways forward (R19). */
  function failAttach(guest: LiveGuest): void {
    clearAttachTimer();
    letGo();
    bootEl.hidden = true;
    iframe.hidden = true;
    errorTitleEl.textContent = `${guest.name} did not respond`;
    errorNoteEl.textContent = frameLoaded
      ? `${guest.name} responded but never completed its handshake, so this page cannot tell whether it is running. It may have failed to load inside the frame, or your browser may be blocking it. Opening it on its own origin is the reliable check.`
      : `${guest.name} is served from ${guest.origin} and did not respond within ${Math.round(ATTACH_TIMEOUT_MS / 1000)} seconds. It may be offline, or your browser may be blocking the embedded frame.`;
    errorOpenEl.href = guest.src;
    errorOpenTextEl.textContent = `Open ${guest.name} in a new tab`;
    errorEl.hidden = false;
    retryBtn.hidden = false;
    setStatus("Could not attach", "error");
  }

  function attachLive(guest: LiveGuest): void {
    guestReady = false;
    frameLoaded = false;
    offlineEl.hidden = true;
    errorEl.hidden = true;
    retryBtn.hidden = true;
    iframe.hidden = false;
    // Covered until it says it is ready, so not a stop for the Tab key either.
    iframe.inert = true;
    letGo();
    letGo = keepPlace(iframe);
    iframe.title = `${guest.name} — ${guest.subtitle}`;
    iframe.setAttribute("allow", `${guest.iframeAllow}; ${NO_STOLEN_FOCUS}`);
    iframe.referrerPolicy =
      guest.id === "flinstone" || guest.id === "flinstone-security" || guest.id === "flinstone-develop"
        ? "strict-origin"
        : "strict-origin-when-cross-origin";

    bootTextEl.textContent = `Attaching ${guest.name} from ${guest.origin}…`;
    bootEl.hidden = false;
    setStatus("Connecting…", "wait");

    clearAttachTimer();
    attachTimer = window.setTimeout(() => {
      failAttach(guest);
    }, ATTACH_TIMEOUT_MS);

    load(guest.src);
  }

  /**
   * Point the frame at a page, or at none. It goes in as a new frame each time:
   * the first page a frame loads adds no step to the browser's history, so Back
   * always leaves this page, whatever has been running in it.
   */
  function load(src: string | null): void {
    const after = iframe.nextSibling;
    const place = iframe.parentNode;
    iframe.remove();
    if (src === null) iframe.removeAttribute("src");
    else iframe.src = src;
    place?.insertBefore(iframe, after);
  }

  /** Not started, because the visitor is not near it yet. */
  function holdLive(guest: LiveGuest): void {
    offlineEl.hidden = true;
    bootTextEl.textContent = `${guest.name} starts when you reach it.`;
    bootEl.hidden = false;
    setStatus("Not started", "off");
  }

  function detachLive(): void {
    guestReady = false;
    frameLoaded = false;
    clearAttachTimer();
    bootEl.hidden = true;
    errorEl.hidden = true;
    retryBtn.hidden = true;
    iframe.hidden = true;
    load(null);
  }

  function showOffline(guest: GuestApp): void {
    if (isLiveGuest(guest)) {
      return;
    }

    detachLive();
    offlineTitleEl.textContent = `${guest.name} has no web build`;
    offlineNoteEl.textContent = guest.note;
    offlineRepoEl.href = guest.repo;
    offlineRepoTextEl.textContent = `Open the ${guest.name} repository`;
    offlineEl.hidden = false;
    setStatus("Not attached", "off");
  }

  function showStage(): void {
    shell.classList.remove("is-minimized");
    stageEl.hidden = false;
    restoreBar.hidden = true;
    refreshStatus();
  }

  function minimize(): void {
    shell.classList.add("is-minimized");
    stageEl.hidden = true;
    restoreText.textContent = `${GUESTS[currentId].name} is minimized. It keeps running in the background.`;
    restoreBar.hidden = false;
    setStatus("Minimized", "off");
  }

  function refreshStatus(): void {
    const guest = GUESTS[currentId];
    if (!isLiveGuest(guest)) {
      setStatus("Not attached", "off");
      return;
    }

    if (!errorEl.hidden) {
      setStatus("Could not attach", "error");
      return;
    }

    if (guestReady) {
      setStatus("Attached · live", "live");
      return;
    }

    if (!near) {
      setStatus("Not started", "off");
      return;
    }

    setStatus(frameLoaded ? "Loaded · no handshake" : "Connecting…", "wait");
  }

  function setGuest(id: GuestId, force = false): void {
    const guest = GUESTS[id];
    const alreadyShowing = currentId === id && !force;

    showStage();
    titleEl.textContent = guest.name;
    subtitleEl.textContent = guest.subtitle;
    shell.dataset.guest = id;
    shell.setAttribute("aria-label", `${guest.name} live lab`);

    for (const [dockId, button] of dockButtons) {
      button.setAttribute("aria-pressed", String(dockId === id));
    }

    if (alreadyShowing && isLiveGuest(guest) && !iframe.hidden) {
      refreshStatus();
      return;
    }

    if (alreadyShowing && !isLiveGuest(guest) && !offlineEl.hidden) {
      refreshStatus();
      return;
    }

    const switchingAwayFromLive = currentId !== id && isLiveGuest(GUESTS[currentId]);
    currentId = id;

    if (switchingAwayFromLive || !isLiveGuest(guest)) {
      detachLive();
    }

    if (isLiveGuest(guest)) {
      if (near) attachLive(guest);
      else holdLive(guest);
      return;
    }

    showOffline(guest);
  }

  function retry(): void {
    const guest = GUESTS[currentId];
    if (!isLiveGuest(guest)) {
      return;
    }

    // Both retry buttons go away while it tries.
    if (document.activeElement === retryBtn || document.activeElement === errorRetryEl) minBtn.focus();
    showStage();
    detachLive();
    attachLive(guest);
  }

  // A cross-origin `load` tells us the frame finished fetching something. It
  // does not tell us the app started, which is why it only downgrades the
  // status rather than declaring success.
  iframe.addEventListener("load", () => {
    if (iframe.hidden) {
      return;
    }

    frameLoaded = true;
    if (!guestReady && errorEl.hidden) {
      bootTextEl.textContent = `${GUESTS[currentId].name} loaded. Waiting for its handshake…`;
      refreshStatus();
    }
  });

  window.addEventListener("message", (event: MessageEvent<unknown>) => {
    const guest = GUESTS[currentId];
    if (!isLiveGuest(guest) || iframe.hidden) {
      return;
    }

    if (event.origin !== guest.origin) {
      return;
    }

    if (event.source !== iframe.contentWindow) {
      return;
    }

    if (!isGuestReadyMessage(guest, event.data)) {
      return;
    }

    guestReady = true;
    iframe.inert = false;
    window.setTimeout(letGo, SETTLES_MS);
    clearAttachTimer();
    bootEl.hidden = true;
    errorEl.hidden = true;
    retryBtn.hidden = true;
    setStatus("Attached · live", "live");
  });

  document.addEventListener("fullscreenchange", () => {
    if (document.fullscreenElement !== shell) {
      shell.classList.remove("is-overlay");
    }
    syncChrome();
    if (!isExpanded(shell)) {
      forgetSlot();
    }
  });

  document.addEventListener("keydown", (event: KeyboardEvent) => {
    if (event.key !== "Escape") {
      return;
    }

    if (shell.classList.contains("is-overlay")) {
      event.preventDefault();
      void exitExpanded();
    }
  });

  fullscreenBtn.addEventListener("click", () => {
    void enterExpanded();
  });
  restoreBtn.addEventListener("click", () => {
    void exitExpanded();
  });
  minBtn.addEventListener("click", () => {
    void exitExpanded().then(() => {
      minimize();
      showBtn.focus();
    });
  });
  showBtn.addEventListener("click", () => {
    showStage();
    minBtn.focus();
  });
  // A control outside the window (the Flinstone page's build switch) asks for
  // another guest by dispatching GUEST_SELECT_EVENT on the mount. The guest is
  // always reloaded, so the lab matches the build the page now describes.
  mount.addEventListener(GUEST_SELECT_EVENT, (event) => {
    const id: unknown = event instanceof CustomEvent ? (event.detail as { id?: unknown } | null)?.id : undefined;
    if (typeof id === "string" && isGuestId(id)) {
      setGuest(id, true);
    }
  });
  retryBtn.addEventListener("click", retry);
  errorRetryEl.addEventListener("click", retry);

  setGuest(initialId, true);
  syncChrome();

  whenNear(mount, NEAR, () => {
    near = true;
    setGuest(currentId, true);
  });
}

function mustQuery<T extends HTMLElement>(
  root: ParentNode,
  selector: string,
  ctor?: new () => T,
): T {
  const node = root.querySelector(selector);
  if (!(node instanceof (ctor ?? HTMLElement))) {
    throw new Error(`Live lab chrome missing ${selector}`);
  }

  return node as T;
}
