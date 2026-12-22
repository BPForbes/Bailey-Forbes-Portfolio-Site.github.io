const NEWSLETTER_API = "https://portfolio-newsletter.dx8tsbf5gq.workers.dev";
function chosenKinds(wantsProjects, wantsExperience) {
  return [...wantsProjects ? ["projects"] : [], ...wantsExperience ? ["experience"] : []];
}
function choiceBody(choice) {
  const { kinds, topics = [], projects, roles } = choice;
  return {
    kinds: [...kinds],
    topics: [...topics],
    ...projects && kinds.includes("projects") ? { projects: [...projects] } : {},
    ...roles && kinds.includes("experience") ? { roles: [...roles] } : {}
  };
}
async function subscribe(email, token, choice = { kinds: ["projects"] }) {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, token, ...choiceBody(choice) }),
      signal: AbortSignal.timeout(3e4)
    });
    const result = await response.json();
    return { ok: response.ok, message: result.message || "Could not confirm the sign-up. Please try again later." };
  } catch {
    return { ok: false, message: "Could not reach the sign-up service. Please try again later." };
  }
}
function freshManageToken(result) {
  const token = result.manage;
  return typeof token === "string" && token.length <= 2048 && /^[\w-]+\.[\w-]+$/.test(token) ? token : void 0;
}
function choiceRowsOf(result) {
  const rows = result.choice?.rows;
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => Array.isArray(row) && row.length === 2 && typeof row[0] === "string" && typeof row[1] === "string");
}
async function preferences(token, action, choice) {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/preferences`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ t: token, action, ...choice ? choiceBody(choice) : {} }),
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
  choiceBody,
  choiceRowsOf,
  chosenKinds,
  freshManageToken,
  preferences,
  subscribe
};
