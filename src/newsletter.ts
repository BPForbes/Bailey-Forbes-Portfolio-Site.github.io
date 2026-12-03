/**
 * "Project updates" sign-up on the home page.
 *
 * The form ships with `hidden` and stays hidden until NEWSLETTER_API (in
 * newsletter-api.ts) names the deployed newsletter Worker (newsletter-worker/README.md,
 * step 8), so nothing
 * on the page offers a sign-up that cannot work. With scripting off it also
 * stays hidden, and the rest of the contact section is unchanged.
 */
import { icon } from './icons.js';
import { loadTurnstile, TURNSTILE_SITE_KEY, type Turnstile } from './turnstile.js';
import { NEWSLETTER_API, subscribe } from './newsletter-api.js';

type Tone = 'wait' | 'ok' | 'error';
const TONE_ICON: Record<Tone, Parameters<typeof icon>[0]> = {
  wait: 'circle-notch',
  ok: 'circle-check',
  error: 'circle-exclamation',
};

const form = document.querySelector<HTMLFormElement>('#newsletter-form');
const status = document.querySelector<HTMLElement>('#newsletter-status');

if (form && status && NEWSLETTER_API) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const container = form.querySelector<HTMLElement>('[data-turnstile]')!;
  let token = '';
  let sending = false;
  let widget = '';
  let turnstile: Turnstile | undefined;

  // Server text goes in as text, never as markup.
  const notice = (text: string, tone?: Tone) => {
    if (tone === undefined) {
      status.textContent = text;
      delete status.dataset.tone;
      return;
    }
    const words = document.createElement('span');
    words.textContent = text;
    status.innerHTML = icon(TONE_ICON[tone]);
    status.append(words);
    status.dataset.tone = tone;
  };

  form.hidden = false;
  loadTurnstile().then(api => {
    turnstile = api;
    widget = api.render(container, {
      sitekey: TURNSTILE_SITE_KEY, action: 'newsletter', size: 'flexible', theme: 'auto',
      callback: (value: string) => { token = value; button.disabled = sending; if (status.textContent === 'Loading verification…') notice('Ready to subscribe.'); },
      'expired-callback': () => { token = ''; button.disabled = true; notice('Verification expired. Please verify again.', 'error'); },
      'error-callback': () => { token = ''; button.disabled = true; notice('Verification unavailable. Please try again later.', 'error'); },
    });
  }, () => notice('Verification could not load. Please try again later.', 'error'));

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !token || !form.reportValidity()) return;
    const email = new FormData(form).get('email');
    sending = true;
    button.disabled = true;
    notice('Signing you up…', 'wait');
    try {
      const result = await subscribe(String(email ?? ''), token);
      notice(result.message, result.ok ? 'ok' : 'error');
      if (result.ok) form.reset();
    } finally { sending = false; token = ''; button.disabled = true; turnstile?.reset(widget); }
  });
}
export {};
