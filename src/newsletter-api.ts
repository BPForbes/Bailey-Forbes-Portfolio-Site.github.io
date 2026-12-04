/**
 * The one call the site makes to the newsletter Worker: ask for a confirmation
 * email. Shared by the "Project updates" form and the contact form's opt-in box.
 *
 * NEWSLETTER_API names the newsletter Worker on workers.dev (newsletter-worker/README.md,
 * step 8). While it is empty both sign-up controls stay hidden.
 */

/** Origin of the newsletter Worker, e.g. https://portfolio-newsletter.<account>.workers.dev. Empty: sign-up hidden. */
export const NEWSLETTER_API: string = 'https://portfolio-newsletter.dx8tsbf5gq.workers.dev';

export type SubscribeResult = { ok: boolean; message: string };

/** Request a confirmation email for `email`. `token` is a token from the page's shared Turnstile widget (src/turnstile.ts). */
export async function subscribe(email: string, token: string): Promise<SubscribeResult> {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, token }),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json() as { message?: string };
    return { ok: response.ok, message: result.message || 'Could not confirm the sign-up. Please try again later.' };
  } catch {
    return { ok: false, message: 'Could not reach the sign-up service. Please try again later.' };
  }
}
