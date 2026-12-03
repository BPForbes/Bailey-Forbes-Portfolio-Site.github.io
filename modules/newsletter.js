import { icon } from "./icons.js";
import { loadTurnstile, TURNSTILE_SITE_KEY } from "./turnstile.js";
const NEWSLETTER_API = "";
const TONE_ICON = {
  wait: "circle-notch",
  ok: "circle-check",
  error: "circle-exclamation"
};
const form = document.querySelector("#newsletter-form");
const status = document.querySelector("#newsletter-status");
if (form && status && NEWSLETTER_API) {
  const button = form.querySelector('button[type="submit"]');
  const container = form.querySelector("[data-turnstile]");
  let token = "";
  let sending = false;
  let widget = "";
  let turnstile;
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
  loadTurnstile().then((api) => {
    turnstile = api;
    widget = api.render(container, {
      sitekey: TURNSTILE_SITE_KEY,
      action: "newsletter",
      size: "flexible",
      theme: "auto",
      callback: (value) => {
        token = value;
        button.disabled = sending;
        if (status.textContent === "Loading verification\u2026") notice("Ready to subscribe.");
      },
      "expired-callback": () => {
        token = "";
        button.disabled = true;
        notice("Verification expired. Please verify again.", "error");
      },
      "error-callback": () => {
        token = "";
        button.disabled = true;
        notice("Verification unavailable. Please try again later.", "error");
      }
    });
  }, () => notice("Verification could not load. Please try again later.", "error"));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || !token || !form.reportValidity()) return;
    const email = new FormData(form).get("email");
    sending = true;
    button.disabled = true;
    notice("Signing you up\u2026", "wait");
    try {
      const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token }),
        signal: AbortSignal.timeout(3e4)
      });
      const result = await response.json();
      notice(result.message || "Could not confirm the sign-up. Please try again later.", response.ok ? "ok" : "error");
      if (response.ok) form.reset();
    } catch {
      notice("Could not reach the sign-up service. Please try again later.", "error");
    } finally {
      sending = false;
      token = "";
      button.disabled = true;
      turnstile?.reset(widget);
    }
  });
}
