import { icon } from './icons.js';
import { setOff, sharedVerification } from './turnstile.js';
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
  const verification = sharedVerification();
  let sending = false;
  /*
   * Optional opt-in to project updates, reusing the address typed above. It is
   * hidden until the newsletter Worker exists. The page's one Turnstile widget
   * covers it too: sending with the box ticked spends a second token, which
   * the widget makes on its own once the first is spent. The box only asks for
   * a confirmation email: nobody is subscribed until they press the button in it.
   */
  const optIn = form.querySelector<HTMLElement>('[data-newsletter-optin]');
  const optInBox = optIn?.querySelector<HTMLInputElement>('input[type="checkbox"]');
  const wantsUpdates = () => Boolean(NEWSLETTER_API && optInBox?.checked);
  const refresh = () => { setOff(button, sending || verification?.state !== 'ready'); };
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
  verification?.onChange(state => {
    refresh();
    if (sending) return;
    if (state === 'ready' && /^(Loading verification|Verification expired)/.test(status.textContent ?? '')) notice('Ready to send.');
    if (state === 'expired') notice('Verification expired. Please do the robot check again.', 'error');
    if (state === 'unavailable') notice('Verification unavailable. Please use the email link.', 'error');
  });
  if (!verification) notice('Verification could not load. Please use the email link.', 'error');
  if (NEWSLETTER_API && optIn) optIn.hidden = false;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || !verification || verification.state !== 'ready' || !form.reportValidity()) return;
    const fields = new FormData(form);
    const updates = wantsUpdates();
    sending = true;
    refresh();
    notice('Sending your message…', 'wait');
    try {
      const token = await verification.take();
      if (!token) { notice('Verification expired. Please do the robot check again.', 'error'); return; }
      const response = await fetch('https://portfolio-contact.dx8tsbf5gq.workers.dev/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: fields.get('name'), email: fields.get('email'), message: fields.get('message'), token }),
        signal: AbortSignal.timeout(30000)
      });
      const result = await response.json() as { message?: string };
      let text = result.message || 'Could not confirm delivery. Please use the email link.';
      let ok = response.ok;
      if (ok && updates) {
        const updatesToken = await verification.take();
        const signUp = updatesToken
          ? await subscribe(String(fields.get('email') ?? ''), updatesToken)
          : { ok: false, message: 'Verification ran out. Choose “Get email updates” to sign up on its own.' };
        text = `${text} ${signUp.ok ? signUp.message : `Email updates: ${signUp.message}`}`;
        ok = signUp.ok;
      }
      notice(text, ok ? 'ok' : 'error');
      if (response.ok) form.reset();
    } catch { notice('Could not confirm delivery. Your message is still here; please use the email link.', 'error'); }
    finally { sending = false; refresh(); }
  });
}
export {};
