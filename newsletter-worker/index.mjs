/**
 * portfolio-newsletter: confirmed opt-in project updates for bailey-forbes.com,
 * with Resend holding the subscriber list.
 *
 *   POST /api/newsletter/subscribe    site form: email + Turnstile token
 *   GET  /newsletter/confirm?t=...    page with a button that confirms
 *   POST /newsletter/confirm          confirms (the button)
 *   POST /api/newsletter/send         the metadata sync's migration events (bearer token)
 *
 * Subscribers are Resend contacts in one segment (NEWSLETTER_SEGMENT_ID). An
 * address is added only when its owner presses the button on the confirmation
 * page, so an unconfirmed address is stored nowhere, and then gets one short
 * welcome email. The confirmation link carries an HMAC-signed token
 * (NEWSLETTER_CONFIRM_KEY); a plain GET never changes anything, because mail
 * scanners follow links.
 *
 * Updates go out as Resend broadcasts to that segment. Resend replaces
 * {{{RESEND_UNSUBSCRIBE_URL}}} with each reader's own link and keeps the
 * unsubscribe state, so this Worker has no unsubscribe route. Each broadcast is
 * named after the events it announces, and the send route reads the existing
 * broadcasts first, so no event is announced twice.
 */

const origins = new Set(['https://bailey-forbes.com', 'https://www.bailey-forbes.com']);
const hostnames = new Set(['bailey-forbes.com', 'www.bailey-forbes.com']);
const linkPrefixes = ['https://github.com/BPForbes/', 'https://bailey-forbes.com/'];
const eventId = /^[A-Za-z0-9:._#/-]{1,200}$/;
const tokenShape = /^[A-Za-z0-9_-]{10,1024}\.[A-Za-z0-9_-]{20,128}$/;
const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const segmentShape = /^[A-Za-z0-9-]{1,100}$/;
const RESEND = 'https://api.resend.com';
const CONFIRM_TTL_SECONDS = 48 * 3600;
/** Sign-ups for one address within this window send one confirmation email (Resend idempotency). */
const RESEND_COOLDOWN_SECONDS = 10 * 60;
const MAX_EVENTS = 20;
/** Broadcast names start with this, then one short hash per announced event. */
export const BROADCAST_PREFIX = 'Project update';
/** Pages of 100 broadcasts read before sending; the newest come first. */
const MAX_BROADCAST_PAGES = 5;

const encoder = new TextEncoder();

function b64url(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function hmacKey(env) {
  return crypto.subtle.importKey('raw', encoder.encode(env.NEWSLETTER_CONFIRM_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Sign {p, e, x}: purpose, email, expiry (unix seconds). */
export async function signToken(env, payload) {
  const body = b64url(encoder.encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(env), encoder.encode(body)));
  return `${body}.${b64url(signature)}`;
}

/** The payload, or undefined when the token is malformed, forged, for another purpose or expired. */
export async function verifyToken(env, token, purpose, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (typeof token !== 'string' || !tokenShape.test(token)) return undefined;
  const [body, signature] = token.split('.');
  try {
    const valid = await crypto.subtle.verify('HMAC', await hmacKey(env), fromB64url(signature), encoder.encode(body));
    if (!valid) return undefined;
    const payload = JSON.parse(new TextDecoder().decode(fromB64url(body)));
    if (payload?.p !== purpose || typeof payload.e !== 'string' || !emailShape.test(payload.e)) return undefined;
    if (typeof payload.x !== 'number' || payload.x < nowSeconds) return undefined;
    return payload;
  } catch {
    return undefined;
  }
}

/** Compare two secrets without leaking where they differ. */
async function sameSecret(a, b) {
  const [left, right] = await Promise.all([a, b].map(async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)))));
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
  return diff === 0;
}

async function readBounded(request, maxBytes) {
  if (Number(request.headers.get('Content-Length')) > maxBytes) return { tooLarge: true };
  const reader = request.body?.getReader();
  if (!reader) return { text: '' };
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) { await reader.cancel(); return { tooLarge: true }; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return { text: new TextDecoder().decode(bytes) };
}

const plain = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const escapeHtml = (text) => text.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

function page(status, title, body, form) {
  const action = form
    ? `<form method="post"><input type="hidden" name="t" value="${escapeHtml(form.token)}"><button type="submit">${escapeHtml(form.label)}</button></form>`
    : '<p><a href="https://bailey-forbes.com/home/">Back to bailey-forbes.com</a></p>';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(title)}</title>
<style>:root{color-scheme:light dark}body{font:1.0625rem/1.6 system-ui,sans-serif;max-width:32rem;margin:4rem auto;padding:0 1rem}button{font:inherit;min-height:2.75rem;padding:.5rem 1.25rem;border-radius:.5rem;border:1px solid currentColor;background:transparent;color:inherit;cursor:pointer}button:focus-visible,a:focus-visible{outline:3px solid #2563eb;outline-offset:2px}</style></head>
<body><main><h1>${escapeHtml(title)}</h1><p>${escapeHtml(body)}</p>${action}</main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

async function resend(env, method, path, body, extraHeaders = {}) {
  return fetch(`${RESEND}${path}`, {
    method,
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...extraHeaders },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
}

async function hex(text, bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));
  return Array.from(digest.slice(0, bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const configured = (env, ...names) => names.every((name) => Boolean(env[name])) && segmentShape.test(env.NEWSLETTER_SEGMENT_ID ?? '');

async function subscribe(request, env, base) {
  const origin = request.headers.get('Origin');
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin' };
  const reply = (status, message) => new Response(JSON.stringify({ message }), { status, headers });
  if (!origins.has(origin)) return reply(403, 'Origin not allowed.');
  headers['Access-Control-Allow-Origin'] = origin;
  if (request.method === 'OPTIONS') {
    headers['Access-Control-Allow-Methods'] = 'POST';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    return new Response(null, { status: 204, headers });
  }
  if (request.method !== 'POST') return reply(405, 'Use POST.');
  if (request.headers.get('Content-Type')?.split(';')[0]?.trim() !== 'application/json') return reply(415, 'Send JSON.');
  if (!env.NEWSLETTER_RATE_LIMITER || !configured(env, 'TURNSTILE_SECRET', 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_CONFIRM_KEY')) {
    return reply(503, 'The newsletter is not available yet.');
  }
  const client = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await env.NEWSLETTER_RATE_LIMITER.limit({ key: `subscribe:${client}` });
  if (!success) return reply(429, 'Too many sign-ups from here. Please try again in a minute.');

  const { text, tooLarge } = await readBounded(request, 4096);
  if (tooLarge) return reply(413, 'Request too large.');
  let data;
  try { data = JSON.parse(text); } catch { return reply(400, 'Invalid request.'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, 'Invalid request.');
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const token = data.token;
  if (!email || email.length > 254 || !emailShape.test(email) || typeof token !== 'string' || !token || token.length > 2048) {
    return reply(400, 'Check your email address and verification.');
  }

  try {
    const verify = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: client === 'unknown' ? undefined : client }),
      signal: AbortSignal.timeout(10000),
    });
    if (!verify.ok) return reply(503, 'Verification unavailable. Please try again.');
    const result = await verify.json();
    if (result.success !== true || !hostnames.has(result.hostname) || result.action !== 'newsletter') {
      return reply(400, 'Verification expired or failed. Please try again.');
    }

    // Every sign-up gets a confirmation email and the same answer, so the form
    // cannot be used to learn who is subscribed. Within one cooldown window the
    // email is identical and carries the same idempotency key, so Resend sends
    // it once however often the form is submitted.
    const slot = Math.floor(Date.now() / 1000 / RESEND_COOLDOWN_SECONDS) * RESEND_COOLDOWN_SECONDS;
    const confirmToken = await signToken(env, { p: 'c', e: email, x: slot + RESEND_COOLDOWN_SECONDS + CONFIRM_TTL_SECONDS });
    const response = await resend(env, 'POST', '/emails', {
      from: env.NEWSLETTER_FROM,
      to: [email],
      subject: 'Confirm your subscription to Bailey Forbes project updates',
      text: [
        'Someone, hopefully you, asked to get emails from bailey-forbes.com when one of Bailey Forbes\'s projects ships a major release.',
        '',
        `Confirm within 48 hours: ${base}/newsletter/confirm?t=${confirmToken}`,
        '',
        'If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.',
      ].join('\n'),
    }, { 'Idempotency-Key': `newsletter-confirm/${await hex(email, 16)}/${slot}` });
    // 409: the same key is in flight or was used, so the email is already on its way.
    if (!response.ok && response.status !== 409) return reply(502, 'Could not send the confirmation email. Please try again later.');
    return reply(200, 'Check your inbox for a link to confirm your subscription.');
  } catch {
    return reply(503, 'Sign-up is unavailable right now. Please try again later.');
  }
}

async function tokenFrom(request, url) {
  const fromQuery = url.searchParams.get('t');
  if (request.method !== 'POST') return fromQuery;
  const type = request.headers.get('Content-Type')?.split(';')[0]?.trim();
  if (type !== 'application/x-www-form-urlencoded') return fromQuery;
  const { text, tooLarge } = await readBounded(request, 4096);
  if (tooLarge) return undefined;
  return new URLSearchParams(text).get('t') ?? fromQuery;
}

/**
 * Make the address a subscribed contact in the segment. A new address is
 * created there; an existing contact (one who unsubscribed before, say) is
 * resubscribed and added, because its owner has just confirmed again.
 */
async function addSubscriber(env, email) {
  const path = `/contacts/${encodeURIComponent(email)}`;
  const existing = await resend(env, 'GET', path);
  if (existing.status === 404) {
    const created = await resend(env, 'POST', '/contacts', { email, unsubscribed: false, segments: [{ id: env.NEWSLETTER_SEGMENT_ID }] });
    return created.ok;
  }
  if (!existing.ok) return false;
  const updated = await resend(env, 'PATCH', path, { unsubscribed: false });
  if (!updated.ok) return false;
  const added = await resend(env, 'POST', `${path}/segments/${encodeURIComponent(env.NEWSLETTER_SEGMENT_ID)}`);
  // 409 and 422 cover a contact that is already in the segment.
  return added.ok || added.status === 409 || added.status === 422;
}

/**
 * One short welcome email after a confirmation. It is a courtesy: a failure is
 * ignored, and pressing the button twice in a day sends it once (idempotency key).
 */
async function sendWelcome(env, email) {
  if (!env.NEWSLETTER_FROM) return;
  try {
    await resend(env, 'POST', '/emails', {
      from: env.NEWSLETTER_FROM,
      to: [email],
      subject: 'You are subscribed to Bailey Forbes project updates',
      text: [
        'Thanks for confirming. You will get an email from bailey-forbes.com when one of Bailey Forbes\'s projects is promoted to its main branch or ships a new major version.',
        '',
        'Every update has a link to unsubscribe.',
      ].join('\n'),
    }, { 'Idempotency-Key': `newsletter-welcome/${await hex(email, 16)}` });
  } catch {
    // The subscription is saved; the welcome is optional.
  }
}

async function confirm(request, env, url) {
  if (!configured(env, 'RESEND_API_KEY', 'NEWSLETTER_CONFIRM_KEY')) return page(503, 'Not available', 'The newsletter is not available yet.');
  if (request.method !== 'GET' && request.method !== 'POST') return page(405, 'Not allowed', 'Use the link in your email.');
  const token = await tokenFrom(request, url);
  const payload = await verifyToken(env, token, 'c');
  if (!payload) return page(400, 'Link expired', 'This confirmation link is invalid or has expired. Please sign up again on bailey-forbes.com.');
  if (request.method === 'GET') {
    return page(200, 'Confirm your subscription', 'Press the button to start getting project updates from bailey-forbes.com.', { token, label: 'Confirm subscription' });
  }
  try {
    if (await addSubscriber(env, payload.e)) {
      await sendWelcome(env, payload.e);
      return page(200, 'You are subscribed', 'You will get an email when a project ships a major release. Every email has an unsubscribe link.');
    }
  } catch {
    // Fall through to the same answer as a refusal.
  }
  return page(502, 'Try again later', 'Your subscription could not be saved just now. Please press the link in your email again later.');
}

function validEvents(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_EVENTS) return undefined;
  const events = [];
  const seen = new Set();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') return undefined;
    const id = typeof raw.id === 'string' ? raw.id : '';
    const href = typeof raw.href === 'string' ? raw.href : '';
    const title = plain(raw.title, 200);
    const project = plain(raw.project, 60);
    if (!eventId.test(id) || seen.has(id) || !title || !linkPrefixes.some((prefix) => href.startsWith(prefix)) || /\s/.test(href) || href.length > 500) return undefined;
    seen.add(id);
    events.push({ id, href, title, project });
  }
  return events;
}

/** The broadcast name for these events: the prefix, then each event's short hash. */
export async function broadcastName(events) {
  const keys = await Promise.all(events.map((event) => hex(event.id, 6)));
  return `${BROADCAST_PREFIX} ${keys.join(' ')}`;
}

/** Our broadcasts as {id, status, keys}, newest first, or undefined if Resend could not be read. */
async function ourBroadcasts(env) {
  const found = [];
  let after = '';
  for (let pageIndex = 0; pageIndex < MAX_BROADCAST_PAGES; pageIndex += 1) {
    const response = await resend(env, 'GET', `/broadcasts?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`);
    if (!response.ok) return undefined;
    const list = await response.json();
    const items = Array.isArray(list?.data) ? list.data : [];
    for (const item of items) {
      const name = typeof item?.name === 'string' ? item.name : '';
      if (!name.startsWith(`${BROADCAST_PREFIX} `)) continue;
      found.push({ id: String(item.id), status: String(item.status ?? ''), keys: name.slice(BROADCAST_PREFIX.length + 1).split(' ').filter(Boolean) });
    }
    if (!list?.has_more || items.length === 0) break;
    after = String(items[items.length - 1].id);
  }
  return found;
}

function updateBody(events) {
  const subject = events.length === 1 ? `Bailey Forbes project update: ${events[0].title}` : `Bailey Forbes project updates: ${events.length} releases`;
  const label = (event) => `${event.project ? `${event.project}: ` : ''}${event.title}`;
  const text = [
    'New on bailey-forbes.com:',
    '',
    ...events.flatMap((event) => [`- ${label(event)}`, `  ${event.href}`, '']),
    'You get this because you confirmed a subscription at bailey-forbes.com.',
    'Unsubscribe: {{{RESEND_UNSUBSCRIBE_URL}}}',
  ].join('\n');
  const items = events.map((event) => `<li><a href="${escapeHtml(event.href)}">${escapeHtml(label(event))}</a></li>`).join('');
  const html = `<p>New on bailey-forbes.com:</p><ul>${items}</ul><p>You get this because you confirmed a subscription at bailey-forbes.com. <a href="{{{RESEND_UNSUBSCRIBE_URL}}}">Unsubscribe</a></p>`;
  return { subject: plain(subject, 200), text, html };
}

async function send(request, env) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!configured(env, 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_SEND_TOKEN')) {
    return reply(503, { message: 'Newsletter not configured.' });
  }
  const presented = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!presented || !(await sameSecret(presented, env.NEWSLETTER_SEND_TOKEN))) return reply(401, { message: 'Unauthorized.' });

  const { text, tooLarge } = await readBounded(request, 65536);
  if (tooLarge) return reply(413, { message: 'Too large.' });
  let data;
  try { data = JSON.parse(text); } catch { return reply(400, { message: 'Invalid JSON.' }); }
  const events = validEvents(data?.events);
  if (!events) return reply(400, { message: 'Invalid events.' });

  try {
    const existing = await ourBroadcasts(env);
    if (!existing) return reply(502, { message: 'Could not read existing broadcasts; nothing sent.' });
    const keyed = await Promise.all(events.map(async (event) => ({ event, key: await hex(event.id, 6) })));
    const announced = new Set(existing.filter((item) => item.status !== 'draft').flatMap((item) => item.keys));
    const fresh = keyed.filter(({ key }) => !announced.has(key));
    if (fresh.length === 0) return reply(200, { message: 'Nothing new.', sent: [], broadcast: null });

    // A draft for exactly these events means an earlier run created it and
    // stopped before sending; send that one instead of a second copy.
    const freshKeys = fresh.map(({ key }) => key);
    const draft = existing.find((item) => item.status === 'draft' && item.keys.length === freshKeys.length && item.keys.every((key) => freshKeys.includes(key)));
    let broadcastId = draft?.id;
    if (!broadcastId) {
      const freshEvents = fresh.map(({ event }) => event);
      const created = await resend(env, 'POST', '/broadcasts', {
        segment_id: env.NEWSLETTER_SEGMENT_ID,
        from: env.NEWSLETTER_FROM,
        name: await broadcastName(freshEvents),
        ...updateBody(freshEvents),
      });
      if (!created.ok) return reply(502, { message: 'Email service refused the broadcast; nothing sent.' });
      broadcastId = (await created.json())?.id;
      if (typeof broadcastId !== 'string' || !broadcastId) return reply(502, { message: 'Email service gave no broadcast id; nothing sent.' });
    }
    const sent = await resend(env, 'POST', `/broadcasts/${encodeURIComponent(broadcastId)}/send`, {});
    if (!sent.ok) return reply(502, { message: 'Email service did not send the broadcast; the next run sends the draft.' });
    return reply(200, { message: 'Sent.', sent: fresh.map(({ event }) => event.id), broadcast: broadcastId });
  } catch {
    return reply(502, { message: 'Email service unreachable; nothing sent.' });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = url.origin;
    switch (url.pathname) {
      case '/api/newsletter/subscribe': return subscribe(request, env, base);
      case '/newsletter/confirm': return confirm(request, env, url);
      case '/api/newsletter/send': return send(request, env);
      default: return new Response(JSON.stringify({ message: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
  },
};
