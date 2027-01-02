import { icon } from "./icons.js";
import { setOff, sharedVerification } from "./turnstile.js";
import { NEWSLETTER_API, subscribe } from "./newsletter-api.js";
const form = document.querySelector("#contact-form");
const status = document.querySelector("#contact-status");
const TONE_ICON = {
  wait: "circle-notch",
  ok: "circle-check",
  error: "circle-exclamation"
};
if (form && status) {
  const button = form.querySelector('button[type="submit"]');
  const verification = sharedVerification();
  let sending = false;
  const optIn = form.querySelector("[data-newsletter-optin]");
  const optInBox = optIn?.querySelector('input[type="checkbox"]');
  const wantsUpdates = () => Boolean(NEWSLETTER_API && optInBox?.checked);
  const refresh = () => {
    setOff(button, sending || verification?.state !== "ready");
  };
  const notice = (text, tone) => {
    if (tone === void 0) {
      status.textContent = text;
      delete status.dataset.tone;
      return;
    }
    const words = document.createElement("span");
    words.textContent = text;
    status.innerHTML = icon(TONE_ICON[tone]);
    status.append(words);
    status.dataset.tone = tone;
  };
  verification?.onChange((state) => {
    refresh();
    if (sending) return;
    if (state === "ready" && /^(Loading verification|Verification expired)/.test(status.textContent ?? "")) notice("Ready to send.");
    if (state === "expired") notice("Verification expired. Please do the robot check again.", "error");
    if (state === "unavailable") notice("Verification unavailable. Please use the email link.", "error");
  });
  if (!verification) notice("Verification could not load. Please use the email link.", "error");
  if (NEWSLETTER_API && optIn) optIn.hidden = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || !verification || verification.state !== "ready" || !form.reportValidity()) return;
    const fields = new FormData(form);
    const updates = wantsUpdates();
    sending = true;
    refresh();
    notice("Sending your message\u2026", "wait");
    try {
      const token = await verification.take();
      if (!token) {
        notice("Verification expired. Please do the robot check again.", "error");
        return;
      }
      const response = await fetch("https://portfolio-contact.dx8tsbf5gq.workers.dev/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: fields.get("name"), email: fields.get("email"), message: fields.get("message"), token }),
        signal: AbortSignal.timeout(3e4)
      });
      const result = await response.json();
      let text = result.message || "Could not confirm delivery. Please use the email link.";
      let ok = response.ok;
      if (ok && updates) {
        const updatesToken = await verification.take();
        const signUp = updatesToken ? await subscribe(String(fields.get("email") ?? ""), updatesToken) : { ok: false, message: "Verification ran out. Choose \u201CGet email updates\u201D to sign up on its own." };
        text = `${text} ${signUp.ok ? signUp.message : `Email updates: ${signUp.message}`}`;
        ok = signUp.ok;
      }
      notice(text, ok ? "ok" : "error");
      if (response.ok) form.reset();
    } catch {
      notice("Could not confirm delivery. Your message is still here; please use the email link.", "error");
    } finally {
      sending = false;
      refresh();
    }
  });
}
