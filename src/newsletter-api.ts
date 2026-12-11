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
 * What a sign-up or a saved preference asks for. `topics` are the newsletter's chosen
 * topic ids (canonical order; empty for none). `projects` and `roles` narrow the emails
 * to those ids; left out, they cover every project and every role.
 */
export type NewsletterChoice = {
  readonly kinds: readonly NewsletterKind[];
  readonly topics?: readonly string[];
  readonly projects?: readonly string[] | undefined;
  readonly roles?: readonly string[] | undefined;
};

/**
 * The Worker's request fields for a choice: `{ kinds, topics, projects, roles }`.
 * `topics` is always a list (the Worker reads [] as none); `projects` is sent only with
 * project releases and `roles` only with experience updates, and each only when it
 * narrows, so an absent list keeps meaning "every one".
 */
export function choiceBody(choice: NewsletterChoice): { kinds: NewsletterKind[]; topics: string[]; projects?: string[]; roles?: string[] } {
  const { kinds, topics = [], projects, roles } = choice;
  return {
    kinds: [...kinds],
    topics: [...topics],
    ...(projects && kinds.includes('projects') ? { projects: [...projects] } : {}),
    ...(roles && kinds.includes('experience') ? { roles: [...roles] } : {}),
  };
}

/**
 * Request a confirmation email for `email`. `token` is a token from the page's shared
 * Turnstile widget (src/turnstile.ts). The contact form's box keeps the default choice,
 * every project's releases only.
 */
export async function subscribe(email: string, token: string, choice: NewsletterChoice = { kinds: ['projects'] }): Promise<SubscribeResult> {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/subscribe`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, token, ...choiceBody(choice) }),
      signal: AbortSignal.timeout(30000),
    });
    const result = await response.json() as { message?: string };
    return { ok: response.ok, message: result.message || 'Could not confirm the sign-up. Please try again later.' };
  } catch {
    return { ok: false, message: 'Could not reach the sign-up service. Please try again later.' };
  }
}

/** The "Your choice" rows the Worker builds for the emails: [label, value] pairs. */
export type ChoiceRow = [string, string];
/** `retry`: the failure is temporary (no answer, a timeout, 429 or 5xx), so the same link can be tried again. */
export type PreferencesResult = SubscribeResult & { email?: string; projects?: string[]; all?: boolean; experience?: boolean; roles?: string[]; topics?: string[]; choice?: { rows?: ChoiceRow[] }; manage?: string; retry?: boolean };

/**
 * The fresh manage token a save answers with (it carries the saved topics), if it has the
 * shape the Worker signs: base64url body, a dot, base64url signature. Anything else is ignored.
 */
export function freshManageToken(result: Pick<PreferencesResult, 'manage'>): string | undefined {
  const token = result.manage;
  return typeof token === 'string' && token.length <= 2048 && /^[\w-]+\.[\w-]+$/.test(token) ? token : undefined;
}

/** Only well-formed rows from the answer: two strings each. Anything else is dropped. */
export function choiceRowsOf(result: Pick<PreferencesResult, 'choice'>): ChoiceRow[] {
  const rows: unknown = result.choice?.rows;
  if (!Array.isArray(rows)) return [];
  return rows.filter((row): row is ChoiceRow => Array.isArray(row) && row.length === 2 && typeof row[0] === 'string' && typeof row[1] === 'string');
}

/**
 * Read (`read`), change (`save`, with a choice) or delete (`delete`) the subscription a
 * preferences link's token names. A reply without `experience` means experience updates
 * are off; a read's `topics` are the topic ids the manage link carries (claim `g`).
 */
export async function preferences(token: string, action: 'read' | 'save' | 'delete', choice?: NewsletterChoice): Promise<PreferencesResult> {
  try {
    const response = await fetch(`${NEWSLETTER_API}/api/newsletter/preferences`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ t: token, action, ...(choice ? choiceBody(choice) : {}) }),
      signal: AbortSignal.timeout(30000),
    });
    const retry = !response.ok && (response.status === 429 || response.status >= 500);
    const result = await response.json().catch(() => ({})) as Omit<PreferencesResult, 'ok'>;
    return { ...result, experience: result.experience === true, ok: response.ok, retry, message: result.message || 'Could not reach the newsletter. Please try again later.' };
  } catch {
    return { ok: false, retry: true, message: 'Could not reach the newsletter. Please try again later.' };
  }
}
