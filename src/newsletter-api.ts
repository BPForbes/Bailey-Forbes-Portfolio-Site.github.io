/**
 * The site's calls to the newsletter Worker: ask for a confirmation email (shared by
 * the "Email updates" form and the contact form's opt-in box), and read, change or
 * delete a subscription from the welcome email's preferences link.
 *
 * NEWSLETTER_API names the newsletter Worker on workers.dev (newsletter-worker/README.md,
 * step 8). While it is empty both sign-up controls stay hidden.
 */

/** Origin of the newsletter Worker, e.g. https://portfolio-newsletter.<account>.workers.dev. Empty: sign-up hidden. */
export const NEWSLETTER_API: string = 'https://portfolio-newsletter.dx8tsbf5gq.workers.dev';

export type SubscribeResult = { ok: boolean; message: string };

/** The two kinds of email a visitor can choose; the Worker's `kinds` request field. */
export type NewsletterKind = 'projects' | 'experience';

/** The kinds whose checkboxes are ticked, in a fixed order; empty means nothing was chosen. */
export function chosenKinds(wantsProjects: boolean, wantsExperience: boolean): NewsletterKind[] {
  return [...(wantsProjects ? ['projects' as const] : []), ...(wantsExperience ? ['experience' as const] : [])];
}

/**
 * Request a confirmation email for `email`. `token` is a token from the page's shared
 * Turnstile widget (src/turnstile.ts). `projects` narrows the emails to those project
 * ids; left out, the subscription covers every project. `kinds` says which emails to
 * send; the contact form's box keeps the default, project releases only.
 */
export async function subscribe(email: string, token: string, projects?: readonly string[], kinds: readonly NewsletterKind[] = ['projects']): Promise<SubscribeResult> {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(projects ? { email, token, projects, kinds } : { email, token, kinds }),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json() as { message?: string };
    return { ok: response.ok, message: result.message || 'Could not confirm the sign-up. Please try again later.' };
  } catch {
    return { ok: false, message: 'Could not reach the sign-up service. Please try again later.' };
  }
}

/** `retry`: the failure is temporary (no answer, a timeout, 429 or 5xx), so the same link can be tried again. */
export type PreferencesResult = SubscribeResult & { email?: string; projects?: string[]; all?: boolean; experience?: boolean; retry?: boolean };

/**
 * Read (`read`), change (`save`, with `projects`; left out means every project) or
 * delete (`delete`) the subscription a preferences link's token names. A `save` sends
 * `kinds`; a reply without `experience` means experience updates are off.
 */
export async function preferences(token: string, action: 'read' | 'save' | 'delete', projects?: readonly string[], kinds?: readonly NewsletterKind[]): Promise<PreferencesResult> {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/preferences`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: token, action, ...(projects ? { projects } : {}), ...(kinds ? { kinds } : {}) }),
      signal: AbortSignal.timeout(30000),
    });
    const retry = !response.ok && (response.status === 429 || response.status >= 500);
    const result = await response.json().catch(() => ({})) as Omit<PreferencesResult, 'ok'>;
    return { ...result, experience: result.experience === true, ok: response.ok, retry, message: result.message || 'Could not reach the newsletter. Please try again later.' };
  } catch {
    return { ok: false, retry: true, message: 'Could not reach the newsletter. Please try again later.' };
  }
}
