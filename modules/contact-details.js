function mountLocalTime() {
  const el = document.querySelector("[data-local-time]");
  if (!el || typeof Intl === "undefined") return;
  const zone = "America/Indiana/Indianapolis";
  let clock;
  let stamp;
  try {
    clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false });
  } catch {
    return;
  }
  const tick = () => {
    const now = /* @__PURE__ */ new Date();
    el.textContent = clock.format(now);
    el.dateTime = stamp.format(now);
  };
  tick();
  const toNextMinute = 6e4 - Date.now() % 6e4;
  window.setTimeout(() => {
    tick();
    window.setInterval(tick, 6e4);
  }, toNextMinute);
}
function mountCopyEmail() {
  const mount = document.querySelector("[data-copy-email]");
  const status = document.querySelector("[data-copy-status]");
  const address = mount?.getAttribute("data-copy-email") ?? "";
  if (!mount || !status || !address || !navigator.clipboard?.writeText) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-btn";
  button.textContent = "Copy";
  button.setAttribute("aria-label", `Copy ${address}`);
  mount.replaceChildren(button);
  let timer = 0;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(address);
      button.textContent = "Copied";
      button.setAttribute("data-copied", "true");
      status.textContent = `${address} copied to the clipboard.`;
    } catch {
      button.textContent = "Copy";
      status.textContent = "Could not copy. The address is the link beside this button.";
      return;
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      button.textContent = "Copy";
      button.removeAttribute("data-copied");
    }, 2e3);
  });
}
function mountContactDetails() {
  mountLocalTime();
  mountCopyEmail();
}
export {
  mountContactDetails
};
