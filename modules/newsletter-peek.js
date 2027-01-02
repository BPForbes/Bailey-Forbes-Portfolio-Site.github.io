const OPEN_AFTER = 120;
const CLOSE_AFTER = 180;
const GAP = 8;
function place(link, panel, screen) {
  const below = screen.height - link.bottom - GAP * 2;
  const above = link.top - GAP * 2;
  const under = panel.height <= below || below >= above;
  const maxHeight = Math.max(96, Math.min(under ? below : above, screen.height * 0.6));
  const height = Math.min(panel.height, maxHeight);
  return {
    left: Math.max(GAP, Math.min(link.left, screen.width - panel.width - GAP)),
    top: Math.max(GAP, under ? link.bottom + GAP : link.top - GAP - height),
    maxHeight
  };
}
let open;
let timer = 0;
function position() {
  if (!open) return;
  const { link, panel } = open;
  panel.style.maxHeight = "";
  const line = link.getClientRects()[0] ?? link.getBoundingClientRect();
  const box = place(line, { width: panel.offsetWidth, height: panel.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight });
  panel.style.left = `${box.left}px`;
  panel.style.top = `${box.top}px`;
  panel.style.maxHeight = `${box.maxHeight}px`;
}
function close() {
  window.clearTimeout(timer);
  open?.panel.hidePopover();
  open = void 0;
}
function show(link, panel) {
  window.clearTimeout(timer);
  if (open?.panel === panel) return;
  close();
  panel.showPopover();
  open = { link, panel };
  position();
}
const later = (run, ms) => {
  window.clearTimeout(timer);
  timer = window.setTimeout(run, ms);
};
function mountPeek(link) {
  const panel = document.getElementById(link.dataset.peek ?? "");
  if (!panel) return;
  link.after(panel);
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
  link.addEventListener("pointerdown", (event) => {
    finger = event.pointerType === "touch";
  });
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
function mountCopy(block) {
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
    }, 2e3);
  });
}
if (typeof document !== "undefined") {
  if (typeof HTMLElement.prototype.showPopover === "function") {
    document.querySelectorAll("[data-peek]").forEach(mountPeek);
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
  document.querySelectorAll("[data-copy]").forEach(mountCopy);
}
export {
  place
};
