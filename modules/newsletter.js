import { icon } from "./icons.js";
import { sharedVerification } from "./turnstile.js";
import { NEWSLETTER_API, preferences, subscribe } from "./newsletter-api.js";
import { TOPIC_FILTER_CHANGE, matchesSelection, parseTopicsParam, topicsOf } from "./topics.js";
const TONE_ICON = {
  wait: "circle-notch",
  ok: "circle-check",
  error: "circle-exclamation"
};
const MANAGE_PREFIX = "#newsletter-manage=";
const NO_MATCH = "None of the projects that send releases match the topics you chose. Clear topics to get every project.";
const form = document.querySelector("#newsletter-form");
const status = document.querySelector("#newsletter-status");
const joined = (names) => names.length <= 1 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
if (form && status && NEWSLETTER_API) {
  const button = form.querySelector('button[type="submit"]');
  const remove = form.querySelector("[data-newsletter-remove]");
  const scope = form.querySelector("[data-newsletter-scope]");
  const current = form.querySelector("[data-newsletter-current]");
  const tiles = Array.from(document.querySelectorAll("[data-newsletter-project]"));
  const nameOf = (tile) => document.getElementById(tile.getAttribute("aria-labelledby") ?? "")?.textContent?.trim() || (tile.dataset.newsletterProject ?? "");
  const nameById = new Map(tiles.map((tile) => [tile.dataset.newsletterProject ?? "", nameOf(tile)]));
  let selected = new Set(parseTopicsParam(window.location.search));
  const choice = () => selected.size === 0 ? void 0 : tiles.filter((tile) => matchesSelection(topicsOf(tile), selected)).map((tile) => tile.dataset.newsletterProject ?? "");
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
  const manageToken = window.location.hash.startsWith(MANAGE_PREFIX) ? window.location.hash.slice(MANAGE_PREFIX.length) : "";
  const verification = manageToken ? void 0 : sharedVerification();
  let sending = false;
  let removed = false;
  let loaded = false;
  let loadSubscription;
  let address = "";
  const showCurrent = (all, projects) => {
    if (!current || !address) return;
    const names = (projects ?? []).map((id) => nameById.get(id) ?? id);
    current.textContent = `Updates for ${address}: ${all ? "every project" : names.length ? joined(names) : "none"}.`;
    current.hidden = false;
  };
  const refresh = () => {
    button.disabled = removed || sending || !manageToken && verification?.state !== "ready";
    if (remove) remove.disabled = removed || sending;
  };
  const describe = () => {
    if (!scope) return;
    const projects = choice();
    const verb = manageToken ? "Saving gives you" : "You will get";
    scope.textContent = projects === void 0 ? `${verb} releases from every project. To get only some, choose topics in Filter by topic above.` : projects.length === 0 ? NO_MATCH : `${verb} releases from ${joined(projects.map((id) => nameById.get(id) ?? id))}, the projects that match the topics you chose above.`;
  };
  document.addEventListener(TOPIC_FILTER_CHANGE, (event) => {
    selected = new Set(event.detail.selected);
    describe();
  });
  describe();
  form.hidden = false;
  if (manageToken) {
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#newsletter-form`);
    for (const part of Array.from(form.querySelectorAll("[data-newsletter-signup]"))) {
      part.hidden = true;
      for (const input of Array.from(part.querySelectorAll("input"))) input.disabled = true;
    }
    button.textContent = "Save my choice";
    if (remove) remove.hidden = false;
    form.scrollIntoView({ block: "start" });
    const load = async () => {
      notice("Loading your subscription\u2026", "wait");
      sending = true;
      refresh();
      const result = await preferences(manageToken, "read");
      sending = false;
      if (!result.ok) {
        if (result.retry) {
          button.textContent = "Try again";
          notice(`${result.message} Press Try again to reload your subscription.`, "error");
        } else {
          removed = true;
          notice(result.message, "error");
        }
        refresh();
        return;
      }
      loaded = true;
      button.textContent = "Save my choice";
      address = result.email ?? "";
      showCurrent(result.all, result.projects);
      notice("Choose topics above, or clear them for every project, then save.");
      refresh();
    };
    void load();
    loadSubscription = load;
    remove?.addEventListener("click", async () => {
      if (sending || removed) return;
      sending = true;
      refresh();
      notice("Removing your address\u2026", "wait");
      const result = await preferences(manageToken, "delete");
      sending = false;
      removed = result.ok;
      notice(result.message, result.ok ? "ok" : "error");
      if (result.ok && current) current.hidden = true;
      refresh();
    });
  } else {
    verification?.onChange((state) => {
      refresh();
      if (sending) return;
      if (state === "ready" && /^(Loading verification|Verification expired)/.test(status.textContent ?? "")) notice("Ready to subscribe.");
      if (state === "expired") notice("Verification expired. Please verify again in the contact form above.", "error");
      if (state === "unavailable") notice("Verification unavailable. Please try again later.", "error");
    });
    if (!verification) notice("Verification could not load. Please try again later.", "error");
  }
  refresh();
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (sending || removed) return;
    if (manageToken && !loaded) {
      await loadSubscription?.();
      return;
    }
    if (!form.reportValidity()) return;
    const projects = choice();
    if (projects?.length === 0) {
      notice(NO_MATCH, "error");
      return;
    }
    if (manageToken) {
      sending = true;
      refresh();
      notice("Saving your choice\u2026", "wait");
      try {
        const result = await preferences(manageToken, "save", projects);
        notice(result.message, result.ok ? "ok" : "error");
        if (result.ok) showCurrent(result.all, result.projects);
      } finally {
        sending = false;
        refresh();
      }
      return;
    }
    if (!verification || verification.state !== "ready") return;
    const email = new FormData(form).get("email");
    sending = true;
    refresh();
    notice("Signing you up\u2026", "wait");
    try {
      const token = await verification.take();
      const result = token ? await subscribe(String(email ?? ""), token, projects) : { ok: false, message: "Verification expired. Please verify again in the contact form above." };
      notice(result.message, result.ok ? "ok" : "error");
      if (result.ok) form.reset();
    } finally {
      sending = false;
      refresh();
    }
  });
}
