const TURNSTILE_SITE_KEY = "0x4AAAAAAE5IcjrbA8vViJbC";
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
export {
  TURNSTILE_SITE_KEY,
  loadTurnstile
};
