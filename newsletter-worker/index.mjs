/**
 * portfolio-newsletter: confirmed opt-in newsletter for bailey-forbes.com.
 *
 *   POST /api/newsletter/subscribe    site form: email + Turnstile token
 *   GET  /newsletter/confirm?t=...    page with a button that confirms
 *   POST /newsletter/confirm          confirms (the button)
 *   GET  /newsletter/unsubscribe?t=   page with a button that unsubscribes
 *   POST /newsletter/unsubscribe      unsubscribes (the button, or RFC 8058 one-click)
 *   POST /api/newsletter/send         the metadata sync's migration events (bearer token)
 *
 * Links in email open a page and need a press, because mail scanners follow
 * links: a plain GET never changes a subscription.
 *
 * Subscribers live in D1 (binding DB), never in the repository. Confirmation and
 * unsubscribe links carry an HMAC-signed token (NEWSLETTER_SIGNING_KEY), so no
 * token is stored. Unsubscribing deletes the row.
 */

const origins = new Set(['https://bailey-forbes.com', 'https://www.bailey-forbes.com']);
const hostnames = new Set(['bailey-forbes.com', 'www.bailey-forbes.com']);
const linkPrefixes = ['https://github.com/BPForbes/', 'https://bailey-forbes.com/'];
const eventId = /^[A-Za-z0-9:._#/-]{1,200}$/;
const tokenShape = /^[A-Za-z0-9_-]{10,1024}\.[A-Za-z0-9_-]{20,128}$/;
const emailShape = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONFIRM_TTL_SECONDS = 48 * 3600;
const PENDING_TTL_DAYS = 7;
const RESEND_COOLDOWN_MS = 10 * 60 * 1000;
const BATCH_SIZE = 100;
const MAX_EVENTS = 20;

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
  return crypto.subtle.importKey('raw', encoder.encode(env.NEWSLETTER_SIGNING_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

/** Sign {p, e, x}: purpose, email, expiry (unix seconds, 0 = none). */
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
    if (typeof payload.x !== 'number' || (payload.x !== 0 && payload.x < nowSeconds)) return undefined;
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

async function sendOne(env, email) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(email),
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) return false;
  const receipt = await response.json();
  return Boolean(receipt?.id);
}

async function unsubscribeUrl(env, base, email) {
  return `${base}/newsletter/unsubscribe?t=${await signToken(env, { p: 'u', e: email, x: 0 })}`;
}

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
  if (!env.DB || !env.NEWSLETTER_RATE_LIMITER || !env.TURNSTILE_SECRET || !env.RESEND_API_KEY || !env.NEWSLETTER_FROM || !env.NEWSLETTER_SIGNING_KEY) {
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

    const now = new Date();
    const cutoff = new Date(now.getTime() - PENDING_TTL_DAYS * 86400000).toISOString();
    await env.DB.prepare("DELETE FROM subscribers WHERE status = 'pending' AND created_at < ?").bind(cutoff).run();

    // The same answer whatever the address's state, so the form cannot be used
    // to learn who is subscribed.
    const accepted = reply(200, 'Check your inbox for a link to confirm your subscription.');
    const existing = await env.DB.prepare('SELECT status, confirmation_sent_at FROM subscribers WHERE email = ?').bind(email).first();
    if (existing?.status === 'confirmed') return accepted;
    if (existing && now.getTime() - Date.parse(existing.confirmation_sent_at) < RESEND_COOLDOWN_MS) return accepted;

    const confirmToken = await signToken(env, { p: 'c', e: email, x: Math.floor(now.getTime() / 1000) + CONFIRM_TTL_SECONDS });
    const sent = await sendOne(env, {
      from: env.NEWSLETTER_FROM,
      to: [email],
      subject: 'Confirm your subscription to Bailey Forbes project updates',
      text: [
        'Someone, hopefully you, asked to get emails from bailey-forbes.com when one of Bailey Forbes\'s projects ships a major release.',
        '',
        `Confirm within 48 hours: ${base}/newsletter/confirm?t=${confirmToken}`,
        '',
        'If this was not you, ignore this email. Nothing is sent unless the address is confirmed.',
      ].join('\n'),
    });
    if (!sent) return reply(502, 'Could not send the confirmation email. Please try again later.');
    const stamp = now.toISOString();
    await env.DB.prepare(
      "INSERT INTO subscribers (email, status, created_at, confirmation_sent_at) VALUES (?, 'pending', ?, ?) " +
      "ON CONFLICT(email) DO UPDATE SET confirmation_sent_at = excluded.confirmation_sent_at WHERE subscribers.status = 'pending'",
    ).bind(email, stamp, stamp).run();
    return accepted;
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

async function confirm(request, env, url) {
  if (!env.DB || !env.NEWSLETTER_SIGNING_KEY) return page(503, 'Not available', 'The newsletter is not available yet.');
  if (request.method !== 'GET' && request.method !== 'POST') return page(405, 'Not allowed', 'Use the link in your email.');
  const token = await tokenFrom(request, url);
  const payload = await verifyToken(env, token, 'c');
  if (!payload) return page(400, 'Link expired', 'This confirmation link is invalid or has expired. Please sign up again on bailey-forbes.com.');
  if (request.method === 'GET') {
    return page(200, 'Confirm your subscription', 'Press the button to start getting project updates from bailey-forbes.com.', { token, label: 'Confirm subscription' });
  }
  const result = await env.DB.prepare("UPDATE subscribers SET status = 'confirmed', confirmed_at = ? WHERE email = ? AND status = 'pending'")
    .bind(new Date().toISOString(), payload.e).run();
  if (result?.meta?.changes === 1) return page(200, 'You are subscribed', 'You will get an email when a project ships a major release. Every email has an unsubscribe link.');
  const row = await env.DB.prepare('SELECT status FROM subscribers WHERE email = ?').bind(payload.e).first();
  if (row?.status === 'confirmed') return page(200, 'Already subscribed', 'This address is already confirmed.');
  return page(400, 'Link expired', 'This sign-up has expired. Please sign up again on bailey-forbes.com.');
}

async function unsubscribe(request, env, url) {
  if (!env.DB || !env.NEWSLETTER_SIGNING_KEY) return page(503, 'Not available', 'The newsletter is not available yet.');
  if (request.method !== 'GET' && request.method !== 'POST') return page(405, 'Not allowed', 'Use the link in your email.');
  const token = await tokenFrom(request, url);
  const payload = await verifyToken(env, token, 'u');
  if (!payload) return page(400, 'Invalid link', 'This unsubscribe link is not valid. Reply to any newsletter email and Bailey will remove you by hand.');
  if (request.method === 'GET') {
    return page(200, 'Unsubscribe', 'Press the button to stop getting project updates from bailey-forbes.com.', { token, label: 'Unsubscribe' });
  }
  await env.DB.prepare('DELETE FROM subscribers WHERE email = ?').bind(payload.e).run();
  return page(200, 'You are unsubscribed', 'Your address has been deleted. You will not get any more project updates.');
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

async function send(request, env, base) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!env.DB || !env.RESEND_API_KEY || !env.NEWSLETTER_FROM || !env.NEWSLETTER_SIGNING_KEY || !env.NEWSLETTER_SEND_TOKEN) {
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

  const placeholders = events.map(() => '?').join(', ');
  const already = await env.DB.prepare(`SELECT id FROM sent_events WHERE id IN (${placeholders})`).bind(...events.map((event) => event.id)).all();
  const done = new Set((already?.results ?? []).map((row) => row.id));
  const fresh = events.filter((event) => !done.has(event.id));
  if (fresh.length === 0) return reply(200, { message: 'Nothing new.', sent: [], recipients: 0 });

  const rows = await env.DB.prepare("SELECT email FROM subscribers WHERE status = 'confirmed' ORDER BY email").all();
  const recipients = (rows?.results ?? []).map((row) => row.email);

  const subject = fresh.length === 1 ? `Bailey Forbes project update: ${fresh[0].title}` : `Bailey Forbes project updates: ${fresh.length} releases`;
  const lines = fresh.flatMap((event) => [`- ${event.project ? `${event.project}: ` : ''}${event.title}`, `  ${event.href}`, '']);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(fresh.map((event) => event.id).join('\n'))));
  const runKey = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, '0')).join('');

  for (let start = 0; start < recipients.length; start += BATCH_SIZE) {
    const chunk = recipients.slice(start, start + BATCH_SIZE);
    const emails = await Promise.all(chunk.map(async (email) => {
      const unsubscribeLink = await unsubscribeUrl(env, base, email);
      return {
        from: env.NEWSLETTER_FROM,
        to: [email],
        subject: plain(subject, 200),
        text: ['New on bailey-forbes.com:', '', ...lines, 'You get this because you confirmed a subscription at bailey-forbes.com.', `Unsubscribe: ${unsubscribeLink}`].join('\n'),
        headers: { 'List-Unsubscribe': `<${unsubscribeLink}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      };
    }));
    try {
      const response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          // A retried run within 24 hours with the same subscribers sends nothing twice.
          'Idempotency-Key': `newsletter-${runKey}-${start / BATCH_SIZE}`,
        },
        body: JSON.stringify(emails),
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) return reply(502, { message: `Email service refused batch ${start / BATCH_SIZE + 1}; nothing marked sent.` });
    } catch {
      return reply(502, { message: `Email service unreachable at batch ${start / BATCH_SIZE + 1}; nothing marked sent.` });
    }
  }

  const stamp = new Date().toISOString();
  await env.DB.batch(fresh.map((event) => env.DB.prepare('INSERT OR IGNORE INTO sent_events (id, sent_at, recipients) VALUES (?, ?, ?)').bind(event.id, stamp, recipients.length)));
  return reply(200, { message: recipients.length ? 'Sent.' : 'No confirmed subscribers yet; events recorded.', sent: fresh.map((event) => event.id), recipients: recipients.length });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const base = url.origin;
    switch (url.pathname) {
      case '/api/newsletter/subscribe': return subscribe(request, env, base);
      case '/newsletter/confirm': return confirm(request, env, url);
      case '/newsletter/unsubscribe': return unsubscribe(request, env, url);
      case '/api/newsletter/send': return send(request, env, base);
      default: return new Response(JSON.stringify({ message: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
  },
};
