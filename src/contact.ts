import { icon } from './icons.js';
import { loadTurnstile, TURNSTILE_SITE_KEY, type Turnstile } from './turnstile.js';
import { NEWSLETTER_API, subscribe } from './newsletter-api.js';

const form = document.querySelector<HTMLFormElement>('#contact-form');
const status = document.querySelector<HTMLElement>('#contact-status');

type Tone = 'wait' | 'ok' | 'error';
const TONE_ICON: Record<Tone, Parameters<typeof icon>[0]> = {
  wait: 'circle-notch',
  ok: 'circle-check',
  error: 'circle-exclamation',
};

if (form && status) {
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const container = form.querySelector<HTMLElement>('[data-turnstile]')!;
  let token = '';
  let sending = false;
  let widget = '';
  let turnstile: Turnstile | undefined;
  /*
   * Optional opt-in to project updates, reusing the address typed above. It is
   * hidden until the newsletter Worker exists. Ticking it renders a second
   * Turnstile widget with the action `newsletter`, because each token is spent
   * by one Worker. The box only asks for a confirmation email: nobody is
   * subscribed until they press the button in it.
   */
  const optIn = form.querySelector<HTMLElement>('[data-newsletter-optin]');
  const optInBox = optIn?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  const optInWidget = form.querySelector<HTMLElement>('[data-turnstile-newsletter]');
  let updatesToken = '';
  let updatesWidget = '';
  const wantsUpdates = () => Boolean(NEWSLETTER_API && optInBox?.checked);
  const refresh = () => { button.disabled = sending || !token || (wantsUpdates() && !updatesToken); };
  /*
   * Peak-End Rule: this line is the last thing a visitor sees for the task
   * the page most wants completed, so "sent", "failed" and "still working"
   * need to look different from each other, not just read different. `tone`
   * drives colour and an icon; the text alone still carries the meaning
   * (R25) for anyone who cannot see either. No tone is the quiet, un-urgent
   * default — loading and "ready to send" are not outcomes worth a colour.
   */
  // Server text, from either Worker, goes in as text, never as markup.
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
  loadTurnstile().then(api => {
    turnstile = api;
    widget = api.render(container, {
      sitekey: TURNSTILE_SITE_KEY, action: 'contact', size: 'flexible', theme: 'auto',
      callback: (value: string) => { token = value; refresh(); if (status.textContent === 'Loading verification…') notice('Ready to send.'); },
      'expired-callback': () => { token = ''; button.disabled = true; notice('Verification expired. Please verify again.', 'error'); },
      'error-callback': () => { token = ''; button.disabled = true; notice('Verification unavailable. Please use the email link.', 'error'); }
    });
  }, () => notice('Verification could not load. Please use the email link.', 'error'));
  if (NEWSLETTER_API && optIn && optInBox && optInWidget) {
    optIn.hidden = false;
    optInBox.addEventListener('change', () => {
      optInWidget.hidden = !optInBox.checked;
      refresh();
      if (!optInBox.checked || updatesWidget) return;
      loadTurnstile().then(api => {
        turnstile = api;
        updatesWidget = api.render(optInWidget, {
          sitekey: TURNSTILE_SITE_KEY, action: 'newsletter', size: 'flexible', theme: 'auto',
          callback: (value: string) => { updatesToken = value; refresh(); },
          'expired-callback': () => { updatesToken = ''; refresh(); },
          'error-callback': () => { updatesToken = ''; refresh(); notice('Project updates are unavailable right now. Untick the box to send your message.', 'error'); },
        });
      }, () => notice('Project updates are unavailable right now. Untick the box to send your message.', 'error'));
    });
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !token || (wantsUpdates() && !updatesToken) || !form.reportValidity()) return;
    const fields = new FormData(form);
    sending = true;
    button.disabled = true;
    notice('Sending your message…', 'wait');
    try {
      const response = await fetch('https://portfolio-contact.dx8tsbf5gq.workers.dev/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fields.get('name'), email: fields.get('email'), message: fields.get('message'), token }),
        signal: AbortSignal.timeout(30000)
      });
      const result = await response.json() as { message?: string };
      let text = result.message || 'Could not confirm delivery. Please use the email link.';
      let ok = response.ok;
      if (ok && wantsUpdates()) {
        const updates = await subscribe(String(fields.get('email') ?? ''), updatesToken);
        text = `${text} ${updates.ok ? updates.message : `Project updates: ${updates.message}`}`;
        ok = updates.ok;
      }
      notice(text, ok ? 'ok' : 'error');
      if (response.ok) { form.reset(); if (optInWidget) optInWidget.hidden = true; }
    } catch { notice('Could not confirm delivery. Your message is still here; please use the email link.', 'error'); }
    finally {
      sending = false; token = ''; button.disabled = true; turnstile?.reset(widget);
      if (updatesWidget) { updatesToken = ''; turnstile?.reset(updatesWidget); }
    }
  });
}
export {};
