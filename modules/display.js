import { createSheet } from "./sheet.js";
const STORAGE_KEY = "bf-display";
const DEFAULTS = { theme: "system", contrast: "system", motion: "system", text: "default" };
const OPTIONS = {
  theme: ["system", "dark", "light"],
  contrast: ["system", "standard", "high"],
  motion: ["system", "full", "reduced"],
  text: ["default", "large"]
};
const LABELS = {
  theme: "Theme",
  contrast: "Contrast",
  motion: "Motion",
  text: "Text size"
};
const OPTION_LABELS = {
  system: "System",
  dark: "Dark",
  light: "Light",
  standard: "Standard",
  high: "High",
  full: "Full",
  reduced: "Reduced",
  default: "Default",
  large: "Larger"
};
function isOption(key, value) {
  return OPTIONS[key].includes(value);
}
function readPrefs() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return { ...DEFAULTS };
  }
  if (raw === null) {
    return { ...DEFAULTS };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ...DEFAULTS };
  }
  const prefs = { ...DEFAULTS };
  if (typeof parsed === "object" && parsed !== null) {
    const record = parsed;
    if (isOption("theme", record.theme)) prefs.theme = record.theme;
    if (isOption("contrast", record.contrast)) prefs.contrast = record.contrast;
    if (isOption("motion", record.motion)) prefs.motion = record.motion;
    if (isOption("text", record.text)) prefs.text = record.text;
  }
  return prefs;
}
function applyPrefs(prefs) {
  const root = document.documentElement;
  const set = (name, value, unsetWhen) => {
    if (value === unsetWhen) {
      root.removeAttribute(name);
    } else {
      root.setAttribute(name, value);
    }
  };
  set("data-theme", prefs.theme, "system");
  set("data-contrast", prefs.contrast, "system");
  set("data-motion", prefs.motion, "system");
  set("data-text", prefs.text, "default");
}
function savePrefs(prefs) {
  try {
    const isDefault = Object.keys(DEFAULTS).every((key) => prefs[key] === DEFAULTS[key]);
    if (isDefault) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    }
  } catch {
  }
}
function prefersReducedMotion() {
  const chosen = typeof document !== "undefined" ? document.documentElement?.getAttribute("data-motion") ?? null : null;
  if (chosen === "reduced") return true;
  if (chosen === "full") return false;
  return typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)").matches : false;
}
function optionId(key, value) {
  return `display-${key}-${value}`;
}
function renderGroup(key, current) {
  const options = OPTIONS[key].map(
    (value) => `
        <label class="choice" for="${optionId(key, value)}">
          <input class="radio" type="radio" name="${key}" value="${value}" id="${optionId(key, value)}"${value === current ? " checked" : ""} />
          ${OPTION_LABELS[value] ?? value}
        </label>`
  ).join("");
  return `
    <fieldset class="display-group">
      <legend>${LABELS[key]}</legend>
      <div class="display-options">${options}</div>
    </fieldset>`;
}
function mountDisplayControl(toggle) {
  let prefs = readPrefs();
  const sheet = createSheet({ id: "display-panel", title: "Display" });
  sheet.body.innerHTML = `
    <p class="display-hint">Kept on this device.</p>
    <form data-display-form>
      ${renderGroup("theme", prefs.theme)}
      ${renderGroup("contrast", prefs.contrast)}
      ${renderGroup("motion", prefs.motion)}
      ${renderGroup("text", prefs.text)}
      <button class="btn btn-ghost display-reset" type="button" data-display-reset>Use system settings</button>
    </form>`;
  const form = sheet.body.querySelector("[data-display-form]");
  const reset = sheet.body.querySelector("[data-display-reset]");
  if (!form || !reset) {
    return;
  }
  const announce = () => {
    document.dispatchEvent(new Event("display-change"));
  };
  const refresh = () => {
    prefs = readPrefs();
    for (const key of Object.keys(DEFAULTS)) {
      const input = form.querySelector(`#${optionId(key, prefs[key])}`);
      if (input) input.checked = true;
    }
    applyPrefs(prefs);
    announce();
  };
  window.addEventListener("storage", (event) => {
    if (event.key === STORAGE_KEY || event.key === null) refresh();
  });
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) refresh();
  });
  toggle.parentElement?.querySelector("[data-theme-toggle]")?.addEventListener("click", () => {
    const dark = prefs.theme === "system" ? window.matchMedia("(prefers-color-scheme: dark)").matches : prefs.theme === "dark";
    savePrefs({ ...prefs, theme: dark ? "light" : "dark" });
    refresh();
  });
  toggle.addEventListener("click", () => {
    sheet.open(toggle, form.querySelector('input[name="theme"]:checked'));
  });
  form.addEventListener("change", () => {
    const data = new FormData(form);
    const pick = (key) => {
      const value = data.get(key);
      return isOption(key, value) ? value : DEFAULTS[key];
    };
    prefs = { theme: pick("theme"), contrast: pick("contrast"), motion: pick("motion"), text: pick("text") };
    applyPrefs(prefs);
    savePrefs(prefs);
    announce();
  });
  reset.addEventListener("click", () => {
    savePrefs(DEFAULTS);
    refresh();
  });
}
export {
  STORAGE_KEY,
  applyPrefs,
  mountDisplayControl,
  prefersReducedMotion,
  readPrefs
};
