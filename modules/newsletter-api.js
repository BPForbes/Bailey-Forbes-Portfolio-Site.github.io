const NEWSLETTER_API = "https://portfolio-newsletter.dx8tsbf5gq.workers.dev";
function chosenKinds(wantsProjects, wantsExperience) {
  return [...wantsProjects ? ["projects"] : [], ...wantsExperience ? ["experience"] : []];
}
async function subscribe(email, token, projects, kinds = ["projects"]) {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(projects ? { email, token, projects, kinds } : { email, token, kinds }),
      signal: AbortSignal.timeout(3e4)
    });
    const result = await response.json();
    return { ok: response.ok, message: result.message || "Could not confirm the sign-up. Please try again later." };
  } catch {
    return { ok: false, message: "Could not reach the sign-up service. Please try again later." };
  }
}
async function preferences(token, action, projects, kinds) {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/preferences`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token, action, ...projects ? { projects } : {}, ...kinds ? { kinds } : {} }),
      signal: AbortSignal.timeout(3e4)
    });
    const retry = !response.ok && (response.status === 429 || response.status >= 500);
    const result = await response.json().catch(() => ({}));
    return { ...result, experience: result.experience === true, ok: response.ok, retry, message: result.message || "Could not reach the newsletter. Please try again later." };
  } catch {
    return { ok: false, retry: true, message: "Could not reach the newsletter. Please try again later." };
  }
}
export {
  NEWSLETTER_API,
  chosenKinds,
  preferences,
  subscribe
};
