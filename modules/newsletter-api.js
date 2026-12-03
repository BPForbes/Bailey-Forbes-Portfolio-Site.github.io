const NEWSLETTER_API = "https://portfolio-newsletter.dx8tsbf5gq.workers.dev";
async function subscribe(email, token) {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, token }),
      signal: AbortSignal.timeout(3e4)
    });
    const result = await response.json();
    return { ok: response.ok, message: result.message || "Could not confirm the sign-up. Please try again later." };
  } catch {
    return { ok: false, message: "Could not reach the sign-up service. Please try again later." };
  }
}
export {
  NEWSLETTER_API,
  subscribe
};
