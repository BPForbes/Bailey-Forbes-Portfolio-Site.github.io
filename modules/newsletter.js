import { icon } from "./icons.js";
import { sharedVerification } from "./turnstile.js";
import { NEWSLETTER_API, subscribe } from "./newsletter-api.js";
const TONE_ICON = {
  wait: "circle-notch",
  ok: "circle-check",
  error: "circle-exclamation"
};
const form = document.querySelector("#newsletter-form");
const status = document.querySelector("#newsletter-status");
if (form && status && NEWSLETTER_API) {
  const button = form.querySelector('button[type="submit"]');
  const verification = sharedVerification();
  let sending = false;
  const refresh = () => {
    button.disabled = sending || verification?.state !== "ready";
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
  form.hidden = false;
  verification?.onChange((state) => {
    refresh();
    if (sending) return;
    if (state === "ready" && /^(Loading verification|Verification expired)/.test(status.textContent ?? "")) notice("Ready to subscribe.");
    if (state === "expired") notice("Verification expired. Please verify again in the contact form above.", "error");
    if (state === "unavailable") notice("Verification unavailable. Please try again later.", "error");
  });
  if (!verification) notice("Verification could not load. Please try again later.", "error");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || !verification || verification.state !== "ready" || !form.reportValidity()) return;
    const email = new FormData(form).get("email");
    sending = true;
    refresh();
    notice("Signing you up\u2026", "wait");
    try {
      const token = await verification.take();
      const result = token ? await subscribe(String(email ?? ""), token) : { ok: false, message: "Verification expired. Please verify again in the contact form above." };
      notice(result.message, result.ok ? "ok" : "error");
      if (result.ok) form.reset();
    } finally {
      sending = false;
      refresh();
    }
  });
}
