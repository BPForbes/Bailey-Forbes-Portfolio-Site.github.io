/**
 * Previews on a newsletter's page: hover, focus or tap a link to code and its lines
 * appear; do the same on a defined term and its meaning appears.
 *
 * The page holds every preview already (scripts/lib/newsletter-render.mjs), in elements
 * the browser keeps closed. Without this script a code link still opens the lines on
 * GitHub and a term still goes to the definitions at the end of the page, so nothing here
 * is the only way to read anything.
 *
 * A mouse opens a preview by resting on the link and closes it by leaving both the link
 * and the preview, so a long excerpt can be scrolled. The keyboard opens it with focus and
 * closes it with Escape or by moving on; it is moved beside its link so that Tab goes into
 * it. A finger opens it with a tap and closes it with a tap anywhere else, because holding
 * a link opens the phone's own menu. The preview has the way on to GitHub.
 */

const OPEN_AFTER = 120;
const CLOSE_AFTER = 180;
const GAP = 8;

/** Where a preview goes: under the link, or over it where there is more room, and always on the screen. */
export function place(
  link: { left: number; top: number; bottom: number },
  panel: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number; maxHeight: number } {
  const below = screen.height - link.bottom - GAP * 2;
  const above = link.top - GAP * 2;
  const under = panel.height <= below || below >= above;
  // Some of the page always stays in reach: a tap on it is how a finger closes the preview.
  const maxHeight = Math.max(96, Math.min(under ? below : above, screen.height * 0.6));
  const height = Math.min(panel.height, maxHeight);
  return {
    left: Math.max(GAP, Math.min(link.left, screen.width - panel.width - GAP)),
    top: Math.max(GAP, under ? link.bottom + GAP : link.top - GAP - height),
    maxHeight,
  };
}

let open: { link: HTMLElement; panel: HTMLElement } | undefined;
let timer = 0;

function position(): void {
  if (!open) return;
  const { link, panel } = open;
  panel.style.maxHeight = "";
  // The first line of a link that wraps, so the preview does not float between its halves.
  const line = link.getClientRects()[0] ?? link.getBoundingClientRect();
  const box = place(line, { width: panel.offsetWidth, height: panel.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
  panel.style.left = `${box.left}px`;
  panel.style.top = `${box.top}px`;
  panel.style.maxHeight = `${box.maxHeight}px`;
}

function close(): void {
  window.clearTimeout(timer);
  open?.panel.hidePopover();
  open = undefined;
}

function show(link: HTMLElement, panel: HTMLElement): void {
  window.clearTimeout(timer);
  if (open?.panel === panel) return;
  close();
  panel.showPopover();
  open = { link, panel };
  position();
}

const later = (run: () => void, ms: number): void => {
  window.clearTimeout(timer);
  timer = window.setTimeout(run, ms);
};

function mountPeek(link: HTMLElement): void {
  const panel = document.getElementById(link.dataset.peek ?? "");
  if (!panel) return;
  link.after(panel);
  // A meaning is short enough to be read out with its word; code is not.
  link.setAttribute(panel.classList.contains("peek-term") ? "aria-describedby" : "aria-details", panel.id);

  let finger = false;
  for (const part of [link, panel]) {
    part.addEventListener("pointerenter", (event) => {
      if (event.pointerType !== "touch") later(() => show(link, panel), open?.panel === panel ? 0 : OPEN_AFTER);
    });
    part.addEventListener("pointerleave", (event) => {
      if (event.pointerType !== "touch") later(close, CLOSE_AFTER);
    });
    part.addEventListener("focusout", (event) => {
      const next = event.relatedTarget;
      if (open?.panel === panel && next instanceof Node && next !== link && !panel.contains(next)) close();
    });
  }
  link.addEventListener("pointerdown", (event) => { finger = event.pointerType === "touch"; });
  link.addEventListener("focus", () => {
    if (link.matches(":focus-visible") && !finger) show(link, panel);
  });
  link.addEventListener("click", (event) => {
    if (!finger) return;
    finger = false;
    event.preventDefault();
    if (open?.panel === panel) close();
    else show(link, panel);
  });
}

/** "Copy" on a block of commands, only where the browser can copy. */
function mountCopy(block: HTMLElement): void {
  const code = block.querySelector("code");
  if (!code || !navigator.clipboard?.writeText) return;
  const button = document.createElement("button");
  const status = document.createElement("span");
  button.type = "button";
  button.className = "copy-btn";
  button.textContent = "Copy";
  button.setAttribute("aria-label", "Copy the commands");
  status.className = "visually-hidden";
  status.setAttribute("role", "status");
  block.append(button, status);
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(code.textContent ?? "");
      button.textContent = "Copied";
      button.dataset.copied = "true";
      status.textContent = "Commands copied to the clipboard.";
    } catch {
      status.textContent = "Could not copy. Select the commands instead.";
      return;
    }
    window.setTimeout(() => {
      button.textContent = "Copy";
      delete button.dataset.copied;
    }, 2000);
  });
}

if (typeof document !== "undefined") {
  if (typeof HTMLElement.prototype.showPopover === "function") {
    document.querySelectorAll<HTMLElement>("[data-peek]").forEach(mountPeek);
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || !open) return;
      const { link, panel } = open;
      if (panel.contains(document.activeElement)) link.focus();
      close();
    });
    document.addEventListener("pointerdown", (event) => {
      if (open && event.target instanceof Node && !open.link.contains(event.target) && !open.panel.contains(event.target)) close();
    });
    window.addEventListener("scroll", position, { passive: true, capture: true });
    window.addEventListener("resize", position);
  }
  document.querySelectorAll<HTMLElement>("[data-copy]").forEach(mountCopy);
}
