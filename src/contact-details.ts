/**
 * Two small conveniences beside the contact details on the home page. Both are
 * extras: the time zone and the address are in the HTML and work without them.
 */

/**
 * The local time where he is. It is read once a minute and never announced
 * (aria-live="off" in the markup), so a screen reader hears whatever it is when
 * it gets there.
 */
function mountLocalTime(): void {
  const el = document.querySelector<HTMLTimeElement>("[data-local-time]");
  if (!el || typeof Intl === "undefined") return;
  const zone = "America/Indiana/Indianapolis";
  let clock: Intl.DateTimeFormat;
  let stamp: Intl.DateTimeFormat;
  try {
    clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit", timeZoneName: "short" });
    stamp = new Intl.DateTimeFormat("sv-SE", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false });
  } catch {
    return;
  }
  const tick = (): void => {
    const now = new Date();
    el.textContent = clock.format(now);
    el.dateTime = stamp.format(now);
  };
  tick();
  // Align to the next minute, then every minute.
  const toNextMinute = 60_000 - (Date.now() % 60_000);
  window.setTimeout(() => {
    tick();
    window.setInterval(tick, 60_000);
  }, toNextMinute);
}

/**
 * "Copy" beside the email address, only where the clipboard API exists: the
 * mailto link is the real route and works regardless. The result is spoken
 * through the status line and shown on the button for ~2s.
 */
function mountCopyEmail(): void {
  const mount = document.querySelector<HTMLElement>("[data-copy-email]");
  const status = document.querySelector<HTMLElement>("[data-copy-status]");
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
    }, 2000);
  });
}

export function mountContactDetails(): void {
  mountLocalTime();
  mountCopyEmail();
}
