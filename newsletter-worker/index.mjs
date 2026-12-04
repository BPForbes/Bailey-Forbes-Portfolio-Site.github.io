/**
 * portfolio-newsletter: confirmed opt-in project updates for bailey-forbes.com,
 * with Resend holding the subscriber list.
 *
 *   POST /api/newsletter/subscribe    site form: email + Turnstile token
 *   GET  /newsletter/confirm?t=...    page with a button that confirms
 *   POST /newsletter/confirm          confirms (the button)
 *   POST /api/newsletter/send         the metadata sync's migration events (bearer token)
 *   POST /api/newsletter/email        one templated email to one address (bearer token)
 *   POST /api/newsletter/resend-events Resend's contact webhook (Svix signature)
 *
 * Subscribers are Resend contacts in one segment (NEWSLETTER_SEGMENT_ID). An
 * address is added only when its owner presses the button on the confirmation
 * page, so an unconfirmed address is stored nowhere, and then gets one short
 * welcome email. The confirmation link carries an HMAC-signed token
 * (NEWSLETTER_CONFIRM_KEY); a plain GET never changes anything, because mail
 * scanners follow links.
 *
 * Updates go out as Resend broadcasts to that segment. Resend replaces
 * {{{RESEND_UNSUBSCRIBE_URL}}} with each reader's own link and runs the
 * unsubscribe page. When a contact becomes unsubscribed, Resend calls the
 * webhook route (signed with RESEND_WEBHOOK_SECRET) and the Worker deletes that
 * contact, so an unsubscribed address is not kept. Signing up again goes through
 * the confirmation email like a new address. Each broadcast is
 * named after the events it announces, and the send route reads the existing
 * broadcasts first, so no event is announced twice.
 *
 * Email content lives in templates.mjs. With NEWSLETTER_RESEND_TEMPLATES set to
 * "on", single emails are sent with the copies published to Resend (by alias),
 * so they can be edited in Resend's dashboard; a template Resend does not have
 * falls back to the local copy. Broadcasts always use the local copy.
 *
 * The public route only ever sends the confirmation template to the address
 * typed in the form. Sending another template to an arbitrary address needs the
 * bearer token, so the Worker cannot be used to mail strangers.
 */

import { TEMPLATES, projectInfo, projectSection, render, requiredKeys } from './templates.mjs';

const origins = new Set(['https://bailey-forbes.com', 'https://www.bailey-forbes.com']);
const hostnames = new Set(['bailey-forbes.com', 'www.bailey-forbes.com']);
/**
 * The page renders one Turnstile widget for both email forms (src/turnstile.ts), with
 * the contact form's action, so the contact Worker needs no change. Tokens are still
 * single-use: each sign-up spends its own.
 */
const TURNSTILE_ACTION = 'contact';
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
/** Kinds the sync sends (scripts/lib/newsletter.mjs); anything else shows no label. */
const EVENT_KINDS = new Set(['promotion', 'major', 'marked']);
const versionText = /^[0-9A-Za-z.+-]{1,40}$/;
/** An event's `source` is its project's repository, from scripts/project-sources.mjs. */
const SOURCE_PREFIX = 'https://github.com/BPForbes/';
/** Broadcast names start with this, then one short hash per announced event. */
export const BROADCAST_PREFIX = 'Project update';
/** Pages of 100 broadcasts read before sending; the newest come first. */
const MAX_BROADCAST_PAGES = 5;
/** Webhook deliveries older or newer than this are refused (replay window). */
const WEBHOOK_TOLERANCE_SECONDS = 5 * 60;
const contactIdShape = /^[A-Za-z0-9-]{1,100}$/;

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

/** Templates the bearer-token route may send. Confirmation needs a signed link and goes only through sign-up. */
const DIRECT_TEMPLATES = new Set(['message', 'welcome']);

/**
 * Send one template to one address. Uses the template published to Resend when
 * NEWSLETTER_RESEND_TEMPLATES is "on", and the local copy otherwise or when
 * Resend refuses the template (not published, renamed). Returns the Response.
 */
async function sendTemplate(env, name, to, variables, { idempotencyKey, subject } = {}) {
  const template = TEMPLATES[name];
  const headers = idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {};
  if (env.NEWSLETTER_RESEND_TEMPLATES === 'on' && template.resend) {
    const viaResend = await resend(env, 'POST', '/emails', {
      from: env.NEWSLETTER_FROM,
      to: [to],
      ...(subject ? { subject } : {}),
      template: { id: template.alias, variables },
    }, headers);
    // 409: already sent with this key. 429 and 5xx: retrying elsewhere would not help.
    if (viaResend.ok || viaResend.status === 409 || viaResend.status === 429 || viaResend.status >= 500) return viaResend;
    if (idempotencyKey) headers['Idempotency-Key'] = `${idempotencyKey}/local`;
  }
  const rendered = render(template, variables);
  return resend(env, 'POST', '/emails', {
    from: env.NEWSLETTER_FROM,
    to: [to],
    subject: subject || rendered.subject,
    html: rendered.html,
    text: rendered.text,
  }, headers);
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
    if (result.success !== true || !hostnames.has(result.hostname) || result.action !== TURNSTILE_ACTION) {
      return reply(400, 'Verification expired or failed. Please try again.');
    }

    // Every sign-up gets a confirmation email and the same answer, so the form
    // cannot be used to learn who is subscribed. Within one cooldown window the
    // email is identical and carries the same idempotency key, so Resend sends
    // it once however often the form is submitted.
    const slot = Math.floor(Date.now() / 1000 / RESEND_COOLDOWN_SECONDS) * RESEND_COOLDOWN_SECONDS;
    const confirmToken = await signToken(env, { p: 'c', e: email, x: slot + RESEND_COOLDOWN_SECONDS + CONFIRM_TTL_SECONDS });
    const response = await sendTemplate(env, 'confirm', email, { CONFIRM_URL: `${base}/newsletter/confirm?t=${confirmToken}` }, {
      idempotencyKey: `newsletter-confirm/${await hex(email, 16)}/${slot}`,
    });
    // 409: the same key is in flight or was used, so the email is already on its way.
    if (!response.ok && response.status !== 409) return reply(502, 'Could not send the confirmation email. Please try again later.');
    return reply(200, 'Check your inbox for a link to confirm your subscription. If it is not there, look in your spam folder.');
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
    await sendTemplate(env, 'welcome', email, {}, { idempotencyKey: `newsletter-welcome/${await hex(email, 16)}` });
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
      return page(200, 'You are subscribed', 'You will get an email when a project ships a release. Every email has an unsubscribe link.');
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
    const kind = EVENT_KINDS.has(raw.kind) ? raw.kind : undefined;
    const version = typeof raw.version === 'string' && versionText.test(raw.version) ? raw.version : undefined;
    const summary = raw.summary === undefined ? undefined : plain(raw.summary, 300);
    const source = typeof raw.source === 'string' && raw.source.startsWith(SOURCE_PREFIX) && !/\s/.test(raw.source) && raw.source.length <= 200 ? raw.source : undefined;
    if (raw.version !== undefined && !version) return undefined;
    if (raw.source !== undefined && !source) return undefined;
    if (!eventId.test(id) || seen.has(id) || !title || !linkPrefixes.some((prefix) => href.startsWith(prefix)) || /\s/.test(href) || href.length > 500) return undefined;
    seen.add(id);
    events.push({ id, href, title, project, ...(kind ? { kind } : {}), ...(version ? { version } : {}), ...(summary ? { summary } : {}), ...(source ? { source } : {}) });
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

/**
 * The update email for these events: one section per project, in the order the
 * projects first appear. The subject names the project and its change when there
 * is one project, and the projects when there are several.
 */
export function updateBody(events) {
  const groups = new Map();
  for (const event of events) {
    if (!groups.has(event.project)) groups.set(event.project, []);
    groups.get(event.project).push(event);
  }
  const names = [...groups.keys()].map((id) => projectInfo(id).name);
  const subject = groups.size === 1
    ? `${names[0]}: ${events.length === 1 ? events[0].title : `${events.length} updates`}`
    : `Project updates: ${names.join(', ')}`;
  const sections = [...groups].map(([id, items]) => projectSection(id, items));
  return render(TEMPLATES.update, {
    SUBJECT: plain(subject, 200),
    ITEMS_HTML: sections.map((section) => section.html).join(''),
    ITEMS_TEXT: sections.map((section) => section.text).join('\n'),
  }, { rawHtml: ['ITEMS_HTML'] });
}

async function authorized(request, env) {
  const presented = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  return Boolean(presented) && sameSecret(presented, env.NEWSLETTER_SEND_TOKEN);
}

/**
 * One templated email to one address, for tests and one-off notes. Bearer token
 * only: a public route that mails any address would be an open relay.
 */
async function direct(request, env) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!env.RESEND_API_KEY || !env.NEWSLETTER_FROM || !env.NEWSLETTER_SEND_TOKEN) return reply(503, { message: 'Newsletter not configured.' });
  if (!(await authorized(request, env))) return reply(401, { message: 'Unauthorized.' });

  const { text, tooLarge } = await readBounded(request, 16384);
  if (tooLarge) return reply(413, { message: 'Too large.' });
  let data;
  try { data = JSON.parse(text); } catch { return reply(400, { message: 'Invalid JSON.' }); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return reply(400, { message: 'Invalid request.' });
  const to = typeof data.to === 'string' ? data.to.trim() : '';
  if (!to || to.length > 254 || !emailShape.test(to)) return reply(400, { message: 'Invalid recipient.' });
  const name = data.template;
  if (typeof name !== 'string' || !DIRECT_TEMPLATES.has(name)) {
    return reply(400, { message: `Unknown template. Use one of: ${[...DIRECT_TEMPLATES].join(', ')}.` });
  }
  const template = TEMPLATES[name];
  const given = data.variables ?? {};
  if (!given || typeof given !== 'object' || Array.isArray(given)) return reply(400, { message: 'Invalid variables.' });
  const declared = new Set(template.variables.map((item) => item.key));
  const variables = {};
  for (const [key, value] of Object.entries(given)) {
    if (!declared.has(key) || typeof value !== 'string' || value.length > 2000) return reply(400, { message: `Invalid variable ${plain(key, 50)}.` });
    variables[key] = value.replace(/\r\n?/g, '\n');
  }
  const missing = requiredKeys(template).filter((key) => !variables[key]);
  if (missing.length) return reply(400, { message: `Missing variables: ${missing.join(', ')}.` });
  const subject = data.subject === undefined ? undefined : plain(data.subject, 200);
  if (data.subject !== undefined && !subject) return reply(400, { message: 'Invalid subject.' });

  try {
    const response = await sendTemplate(env, name, to, variables, { subject });
    if (!response.ok) return reply(502, { message: 'Email service refused the email.' });
    const receipt = await response.json();
    return reply(200, { message: 'Sent.', id: typeof receipt?.id === 'string' ? receipt.id : null });
  } catch {
    return reply(502, { message: 'Email service unreachable.' });
  }
}

async function send(request, env) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!configured(env, 'RESEND_API_KEY', 'NEWSLETTER_FROM', 'NEWSLETTER_SEND_TOKEN')) {
    return reply(503, { message: 'Newsletter not configured.' });
  }
  if (!(await authorized(request, env))) return reply(401, { message: 'Unauthorized.' });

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

/**
 * Check a Resend webhook delivery. Resend signs with Svix: HMAC-SHA256, keyed with
 * the base64 part of the whsec_ secret, over "id.timestamp.body"; the header lists
 * one or more "v1,<base64>" signatures separated by spaces.
 * https://docs.svix.com/receiving/verifying-payloads/how-manual
 */
export async function verifyWebhook(secret, headers, body, nowSeconds = Math.floor(Date.now() / 1000)) {
  const id = headers.get('svix-id');
  const timestamp = headers.get('svix-timestamp');
  const signatures = headers.get('svix-signature');
  if (typeof secret !== 'string' || !secret.startsWith('whsec_')) return false;
  if (!id || !timestamp || !signatures || id.length > 200 || signatures.length > 2000 || !/^[0-9]{1,12}$/.test(timestamp)) return false;
  if (Math.abs(nowSeconds - Number(timestamp)) > WEBHOOK_TOLERANCE_SECONDS) return false;
  try {
    const key = await crypto.subtle.importKey('raw', fromB64url(secret.slice('whsec_'.length)), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    const content = encoder.encode(`${id}.${timestamp}.${body}`);
    for (const entry of signatures.split(' ')) {
      const [version, signature] = entry.split(',');
      if (version !== 'v1' || !signature) continue;
      // crypto.subtle.verify compares in constant time.
      if (await crypto.subtle.verify('HMAC', key, fromB64url(signature), content)) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Whether the contact is in NEWSLETTER_SEGMENT_ID. Resend's documented payload lists
 * segment_ids, but the live contact.updated delivery leaves them out, so they are
 * read from the contact's segments when absent. Undefined when that read fails.
 */
async function inNewsletterSegment(env, contact) {
  if (Array.isArray(contact.segment_ids)) return contact.segment_ids.includes(env.NEWSLETTER_SEGMENT_ID);
  const response = await resend(env, 'GET', `/contacts/${encodeURIComponent(contact.id)}/segments`);
  if (response.status === 404) return false;
  if (!response.ok) return undefined;
  const list = await response.json();
  return Array.isArray(list?.data) && list.data.some((segment) => segment?.id === env.NEWSLETTER_SEGMENT_ID);
}

/**
 * Resend's contact webhook. A newsletter contact (one in NEWSLETTER_SEGMENT_ID)
 * that has become unsubscribed, through the link in an update email or the
 * dashboard, is deleted, so the address is not kept. Contacts outside the segment
 * belong to something else in the account and are left alone. Every other event
 * is acknowledged and ignored. A failed delete answers 502, and
 * Resend retries the delivery; a contact already gone counts as deleted.
 */
async function resendEvents(request, env) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (request.method !== 'POST') return reply(405, { message: 'Use POST.' });
  if (!configured(env, 'RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET')) return reply(503, { message: 'Webhook not configured.' });

  const { text, tooLarge } = await readBounded(request, 65536);
  if (tooLarge) return reply(413, { message: 'Too large.' });
  if (!(await verifyWebhook(env.RESEND_WEBHOOK_SECRET, request.headers, text))) return reply(401, { message: 'Unauthorized.' });
  let event;
  try { event = JSON.parse(text); } catch { return reply(400, { message: 'Invalid JSON.' }); }

  const contact = event?.data;
  if (event?.type !== 'contact.updated' || contact?.unsubscribed !== true) return reply(200, { message: 'Ignored.' });
  if (typeof contact.id !== 'string' || !contactIdShape.test(contact.id)) return reply(400, { message: 'Invalid contact.' });
  try {
    const inSegment = await inNewsletterSegment(env, contact);
    if (inSegment === undefined) return reply(502, { message: 'Could not read the contact\'s segments.' });
    if (!inSegment) return reply(200, { message: 'Not a newsletter contact.' });
    const deleted = await resend(env, 'DELETE', `/contacts/${encodeURIComponent(contact.id)}`);
    if (!deleted.ok && deleted.status !== 404) return reply(502, { message: 'Email service did not delete the contact.' });
    return reply(200, { message: 'Deleted.' });
  } catch {
    return reply(502, { message: 'Email service unreachable.' });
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
      case '/api/newsletter/email': return direct(request, env);
      case '/api/newsletter/resend-events': return resendEvents(request, env);
      default: return new Response(JSON.stringify({ message: 'Not found.' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
  },
};
