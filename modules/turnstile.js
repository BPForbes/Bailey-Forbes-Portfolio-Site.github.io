import { whenNear } from "./near.js";
const TURNSTILE_SITE_KEY = "0x4AAAAAAE5IcjrbA8vViJbC";
const EMAIL_ACTION = "contact";
let loading;
function loadTurnstile() {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    script.onload = () => {
      const api = window.turnstile;
      if (api) resolve(api);
      else reject(new Error("Turnstile did not start"));
    };
    script.onerror = () => reject(new Error("Turnstile could not load"));
    document.head.append(script);
  });
  return loading;
}
function createVerification(start, element) {
  let state = "loading";
  let token = "";
  let api;
  let widget = "";
  const listeners = [];
  const waiters = [];
  const set = (next) => {
    if (next === state) return;
    state = next;
    for (const listener of listeners) listener(state);
  };
  const renew = () => {
    if (api && widget) api.reset(widget);
  };
  start.then((loaded) => {
    api = loaded;
    widget = loaded.render(element, {
      sitekey: TURNSTILE_SITE_KEY,
      action: EMAIL_ACTION,
      size: "flexible",
      theme: "auto",
      callback: (value) => {
        const waiter = waiters.shift();
        if (waiter) {
          waiter(value);
          renew();
          set("pending");
          return;
        }
        token = value;
        set("ready");
      },
      "expired-callback": () => {
        token = "";
        set("expired");
      },
      "error-callback": () => {
        token = "";
        for (const waiter of waiters.splice(0)) waiter(void 0);
        set("unavailable");
      }
    });
  }).catch(() => {
    for (const waiter of waiters.splice(0)) waiter(void 0);
    set("unavailable");
  });
  return {
    get state() {
      return state;
    },
    take(timeoutMs = 6e4) {
      if (token) {
        const value = token;
        token = "";
        renew();
        set("pending");
        return Promise.resolve(value);
      }
      if (state === "unavailable") return Promise.resolve(void 0);
      return new Promise((resolve) => {
        const waiter = (value) => {
          clearTimeout(timer);
          resolve(value);
        };
        const timer = setTimeout(() => {
          const index = waiters.indexOf(waiter);
          if (index >= 0) waiters.splice(index, 1);
          resolve(void 0);
        }, timeoutMs);
        waiters.push(waiter);
      });
    },
    onChange(listener) {
      listeners.push(listener);
    }
  };
}
let shared;
function sharedVerification() {
  if (shared) return shared;
  const element = document.querySelector("[data-turnstile]");
  if (!element) return void 0;
  const near = new Promise((resolve) => whenNear(element.closest("section") ?? element, "100% 0px", resolve));
  shared = createVerification(near.then(loadTurnstile), element);
  return shared;
}
function setOff(button, off) {
  const focused = off && document.activeElement === button;
  button.disabled = off && !focused;
  if (focused) {
    button.setAttribute("aria-disabled", "true");
    button.addEventListener("blur", () => {
      if (button.getAttribute("aria-disabled") === "true") button.disabled = true;
    }, { once: true });
  } else {
    button.removeAttribute("aria-disabled");
  }
}
export {
  EMAIL_ACTION,
  TURNSTILE_SITE_KEY,
  createVerification,
  loadTurnstile,
  setOff,
  sharedVerification
};
