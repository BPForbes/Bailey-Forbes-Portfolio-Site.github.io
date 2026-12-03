import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { BROADCAST_PREFIX, broadcastName, signToken, verifyToken } from './index.mjs';
import { TEMPLATES, render, requiredKeys } from './templates.mjs';

const environment = (overrides = {}) => ({
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  ...overrides,
});

const base = 'https://newsletter.example';
const subscribeRequest = (body = { email: 'Reader@Example.com', token: 'turnstile' }, origin = 'https://bailey-forbes.com') =>
  new Request(`${base}/api/newsletter/subscribe`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * A stand-in for Turnstile and the parts of the Resend API the Worker uses.
 * `resend` maps "METHOD /path" (path without query) to a status or a body.
 */
function mockProviders(t, { verification = { success: true, hostname: 'bailey-forbes.com', action: 'newsletter' }, resend = {}, broadcasts = [] } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(String(url));
    const method = options?.method ?? 'GET';
    calls.push({ url: String(url), route: `${method} ${target.pathname}`, options, body: options?.body ? JSON.parse(options.body) : undefined });
    if (target.hostname.includes('cloudflare')) return Response.json(verification);
    const route = `${method} ${target.pathname}`;
    if (route in resend) {
      const answer = resend[route];
      return typeof answer === 'number' ? Response.json({ message: 'mock' }, { status: answer }) : Response.json(answer);
    }
    if (route === 'GET /broadcasts') return Response.json({ object: 'list', has_more: false, data: broadcasts });
    if (route === 'POST /broadcasts') return Response.json({ object: 'broadcast', id: 'broadcast-new' });
    if (route.startsWith('GET /contacts/')) return Response.json({ message: 'not found' }, { status: 404 });
    return Response.json({ id: 'ok' });
  });
  return calls;
}

const resendCalls = (calls) => calls.filter((call) => call.url.startsWith('https://api.resend.com'));
const confirmLink = (call) => new URL(call.body.text.match(/https:\S+\/newsletter\/confirm\?t=\S+/)[0]);
const formPost = (url, token) =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: token ? `t=${encodeURIComponent(token)}` : '' });

test('tokens are bound to purpose, signature and expiry', async () => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'a@example.com', x: 2000 });
  assert.equal((await verifyToken(env, token, 'c', 1000))?.e, 'a@example.com');
  assert.equal(await verifyToken(env, token, 'u', 1000), undefined);
  assert.equal(await verifyToken(env, token, 'c', 3000), undefined);
  assert.equal(await verifyToken({ ...env, NEWSLETTER_CONFIRM_KEY: 'another-key-entirely-for-tests' }, token, 'c', 1000), undefined);
  const [body, signature] = token.split('.');
  assert.equal(await verifyToken(env, `${body}x.${signature}`, 'c', 1000), undefined);
});

test('sign-up fails closed and refuses foreign origins without calling providers', async (t) => {
  const calls = mockProviders(t);
  assert.equal((await worker.fetch(subscribeRequest(), {})).status, 503);
  assert.equal((await worker.fetch(subscribeRequest(), environment({ NEWSLETTER_SEGMENT_ID: '' }))).status, 503);
  assert.equal((await worker.fetch(subscribeRequest(undefined, 'https://evil.example'), environment())).status, 403);
  assert.equal(calls.length, 0);
});

test('sign-up is rate limited per client', async (t) => {
  const calls = mockProviders(t);
  const env = environment({ NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal((await worker.fetch(subscribeRequest(), env)).status, 429);
  assert.equal(calls.length, 0);
});

test('Turnstile must pass for this site and the newsletter action', async (t) => {
  for (const verification of [{ success: false }, { success: true, hostname: 'evil.example', action: 'newsletter' }, { success: true, hostname: 'bailey-forbes.com', action: 'contact' }]) {
    const calls = mockProviders(t, { verification });
    assert.equal((await worker.fetch(subscribeRequest(), environment())).status, 400);
    assert.equal(resendCalls(calls).length, 0);
    t.mock.restoreAll();
  }
});

test('sign-up only emails a confirmation link and stores nothing at Resend', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(subscribeRequest(), environment());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://bailey-forbes.com');
  const sent = resendCalls(calls);
  assert.deepEqual(sent.map((call) => call.route), ['POST /emails']);
  assert.deepEqual(sent[0].body.to, ['reader@example.com']);
  assert.match(sent[0].options.headers['Idempotency-Key'], /^newsletter-confirm\/[0-9a-f]{32}\/\d+$/);
  assert.ok(!sent[0].options.headers['Idempotency-Key'].includes('reader'), 'the key does not name the address');
});

test('repeat sign-ups in one window send an identical email under one key', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  const first = await (await worker.fetch(subscribeRequest(), env)).json();
  const again = await worker.fetch(subscribeRequest(), env);
  assert.deepEqual(await again.json(), first, 'the same answer, whatever the address state');
  const [a, b] = resendCalls(calls);
  // Two calls at a window edge may straddle it; then each is its own window.
  if (a.options.headers['Idempotency-Key'] === b.options.headers['Idempotency-Key']) assert.deepEqual(a.body, b.body);
});

test('a refused confirmation email is reported, a duplicate key is not', async (t) => {
  mockProviders(t, { resend: { 'POST /emails': 422 } });
  assert.equal((await worker.fetch(subscribeRequest(), environment())).status, 502);
  t.mock.restoreAll();
  mockProviders(t, { resend: { 'POST /emails': 409 } });
  assert.equal((await worker.fetch(subscribeRequest(), environment())).status, 200);
});

test('confirmed opt-in: the contact is created only when the button is pressed', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  await worker.fetch(subscribeRequest(), env);
  const link = confirmLink(resendCalls(calls)[0]);

  const page = await worker.fetch(new Request(link), env);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<button type="submit">Confirm subscription<\/button>/);
  assert.equal(resendCalls(calls).length, 1, 'a GET (mail scanner) changes nothing');

  const confirmed = await worker.fetch(formPost(`${base}/newsletter/confirm`, link.searchParams.get('t')), env);
  assert.equal(confirmed.status, 200);
  const create = resendCalls(calls).find((call) => call.route === 'POST /contacts');
  assert.deepEqual(create.body, { email: 'reader@example.com', unsubscribed: false, segments: [{ id: 'segment-1' }] });
  const welcome = resendCalls(calls).at(-1);
  assert.equal(welcome.route, 'POST /emails');
  assert.deepEqual(welcome.body.to, ['reader@example.com']);
  assert.match(welcome.body.subject, /You are subscribed/);
  assert.match(welcome.options.headers['Idempotency-Key'], /^newsletter-welcome\/[0-9a-f]{32}$/);
});

test('a failed welcome email does not undo the subscription', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'a@example.com', x: Math.floor(Date.now() / 1000) + 60 });
  mockProviders(t, { resend: { 'POST /emails': 500 } });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 200);
});

test('confirming an existing contact resubscribes it and adds it to the segment', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'back@example.com', x: Math.floor(Date.now() / 1000) + 60 });
  const calls = mockProviders(t, { resend: { 'GET /contacts/back%40example.com': { object: 'contact', unsubscribed: true }, 'POST /contacts/back%40example.com/segments/segment-1': 409 } });
  const response = await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env);
  assert.equal(response.status, 200);
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes, ['GET /contacts/back%40example.com', 'PATCH /contacts/back%40example.com', 'POST /contacts/back%40example.com/segments/segment-1', 'POST /emails']);
  assert.deepEqual(resendCalls(calls)[1].body, { unsubscribed: false });
});

test('a failed save says so instead of claiming a subscription', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'a@example.com', x: Math.floor(Date.now() / 1000) + 60 });
  mockProviders(t, { resend: { 'POST /contacts': 422 } });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 502);
});

test('expired or forged links change nothing', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  const expired = await signToken(env, { p: 'c', e: 'a@example.com', x: 1 });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, expired), env)).status, 400);
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, 'not-a-token'), env)).status, 400);
  assert.equal(calls.length, 0);
});

const sendRequest = (events, token = 'test-send-token') =>
  new Request(`${base}/api/newsletter/send`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ events }) });
const event = { id: 'promotion:BPForbes/Bailey-Forbes-Flinstone#371', project: 'flinstone', title: 'Promote develop to main', href: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/371' };
const second = { id: 'major:keyquorum:2.0.0', project: 'keyquorum', title: 'keyquorum 2.0.0 released', href: 'https://github.com/BPForbes/KeyQuorum' };

test('send needs the bearer token and well-formed events', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  assert.equal((await worker.fetch(sendRequest([event], 'wrong'), env)).status, 401);
  assert.equal((await worker.fetch(sendRequest([{ ...event, href: 'https://evil.example/' }]), env)).status, 400);
  assert.equal((await worker.fetch(sendRequest([event, event]), env)).status, 400);
  assert.equal((await worker.fetch(sendRequest([]), env)).status, 400);
  assert.equal((await worker.fetch(sendRequest([event]), { ...env, NEWSLETTER_SEND_TOKEN: undefined })).status, 503);
  assert.equal(calls.length, 0);
});

test('send creates and sends one broadcast to the segment, with Resend\'s unsubscribe link', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(sendRequest([event, second]), environment());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Sent.', sent: [event.id, second.id], broadcast: 'broadcast-new' });
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes, ['GET /broadcasts', 'POST /broadcasts', 'POST /broadcasts/broadcast-new/send']);
  const created = resendCalls(calls)[1].body;
  assert.equal(created.segment_id, 'segment-1');
  assert.equal(created.name, await broadcastName([event, second]));
  assert.match(created.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.match(created.html, /href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/);
  assert.match(created.html, /<a [^>]*href="https:\/\/github\.com\/BPForbes\/Bailey-Forbes-Flinstone\/pull\/371">flinstone: Promote develop to main<\/a>/);
  assert.ok(!JSON.stringify(created).includes('test-send-token'));
});

test('an event already in a sent broadcast is not announced again', async (t) => {
  const name = await broadcastName([event]);
  const calls = mockProviders(t, { broadcasts: [{ id: 'old', name, status: 'sent' }, { id: 'other', name: 'Spring sale', status: 'sent' }] });
  const env = environment();
  assert.deepEqual(await (await worker.fetch(sendRequest([event]), env)).json(), { message: 'Nothing new.', sent: [], broadcast: null });
  const mixed = await (await worker.fetch(sendRequest([event, second]), env)).json();
  assert.deepEqual(mixed.sent, [second.id]);
  const created = resendCalls(calls).find((call) => call.route === 'POST /broadcasts').body;
  assert.equal(created.name, await broadcastName([second]));
});

test('a draft left by a stopped run is sent instead of a second copy', async (t) => {
  const name = await broadcastName([event]);
  const calls = mockProviders(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }] });
  const response = await (await worker.fetch(sendRequest([event]), environment())).json();
  assert.equal(response.broadcast, 'draft-1');
  assert.deepEqual(resendCalls(calls).map((call) => call.route), ['GET /broadcasts', 'POST /broadcasts/draft-1/send']);
});

test('nothing is sent when existing broadcasts cannot be read or the create fails', async (t) => {
  let calls = mockProviders(t, { resend: { 'GET /broadcasts': 500 } });
  assert.equal((await worker.fetch(sendRequest([event]), environment())).status, 502);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), ['GET /broadcasts']);
  t.mock.restoreAll();
  calls = mockProviders(t, { resend: { 'POST /broadcasts': 422 } });
  assert.equal((await worker.fetch(sendRequest([event]), environment())).status, 502);
  assert.ok(!resendCalls(calls).some((call) => call.route.endsWith('/send')));
});

test('broadcast names hold one short hash per event after the prefix', async () => {
  const name = await broadcastName([event, second]);
  assert.match(name, new RegExp(`^${BROADCAST_PREFIX} [0-9a-f]{12} [0-9a-f]{12}$`));
  assert.ok(!name.includes('Flinstone'), 'names carry no event text');
});

test('the old unsubscribe route is gone and unknown paths are 404', async () => {
  assert.equal((await worker.fetch(new Request(`${base}/newsletter/unsubscribe`), environment())).status, 404);
  assert.equal((await worker.fetch(new Request(`${base}/`), environment())).status, 404);
});

const emailRequest = (body, token = 'test-send-token') =>
  new Request(`${base}/api/newsletter/email`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('the direct email route needs the bearer token and a known template', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  const good = { to: 'reader@example.com', template: 'message', variables: { MESSAGE: 'Hello' } };
  assert.equal((await worker.fetch(emailRequest(good, 'wrong'), env)).status, 401);
  assert.equal((await worker.fetch(emailRequest(good), { ...env, NEWSLETTER_SEND_TOKEN: undefined })).status, 503);
  assert.equal((await worker.fetch(emailRequest({ ...good, template: 'confirm' }), env)).status, 400);
  assert.equal((await worker.fetch(emailRequest({ ...good, template: 'update' }), env)).status, 400);
  assert.equal((await worker.fetch(emailRequest({ ...good, to: 'not-an-address' }), env)).status, 400);
  assert.equal((await worker.fetch(emailRequest({ ...good, variables: {} }), env)).status, 400);
  assert.equal((await worker.fetch(emailRequest({ ...good, variables: { MESSAGE: 'x', OTHER: 'y' } }), env)).status, 400);
  assert.equal((await worker.fetch(emailRequest({ ...good, variables: { MESSAGE: 'x'.repeat(2001) } }), env)).status, 400);
  assert.equal(resendCalls(calls).length, 0);
});

test('the direct email route sends the rendered template with the given subject', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(emailRequest({ to: 'reader@example.com', template: 'message', subject: 'Message from claude', variables: { MESSAGE: 'Hi <there>' } }), environment());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Sent.', id: 'ok' });
  const [sent] = resendCalls(calls);
  assert.equal(sent.route, 'POST /emails');
  assert.deepEqual(sent.body.to, ['reader@example.com']);
  assert.equal(sent.body.subject, 'Message from claude');
  assert.match(sent.body.html, /Hi &lt;there&gt;/);
  assert.match(sent.body.html, /A message from bailey-forbes\.com/);
  assert.match(sent.body.text, /Hi <there>/);
  assert.equal(sent.body.template, undefined);
});

test('with Resend templates on, emails use the published template and fall back to the local copy', async (t) => {
  let calls = mockProviders(t);
  const env = environment({ NEWSLETTER_RESEND_TEMPLATES: 'on' });
  assert.equal((await worker.fetch(emailRequest({ to: 'reader@example.com', template: 'message', variables: { MESSAGE: 'Hello' } }), env)).status, 200);
  let sent = resendCalls(calls);
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].body.template, { id: 'newsletter-message', variables: { MESSAGE: 'Hello' } });
  assert.equal(sent[0].body.html, undefined);
  t.mock.restoreAll();

  calls = mockProviders(t, { resend: { 'POST /emails': 422 } });
  await worker.fetch(subscribeRequest(), env);
  sent = resendCalls(calls);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body.template.id, 'newsletter-confirm');
  assert.match(sent[0].body.template.variables.CONFIRM_URL, /\/newsletter\/confirm\?t=/);
  assert.match(sent[1].options.headers['Idempotency-Key'], /^newsletter-confirm\/[0-9a-f]{32}\/\d+\/local$/);
  assert.match(sent[1].body.text, /\/newsletter\/confirm\?t=/);
});

test('templates fill declared variables, escape HTML and leave Resend placeholders', () => {
  const filled = render(TEMPLATES.message, { MESSAGE: '<b>&</b>' });
  assert.match(filled.html, /&lt;b&gt;&amp;&lt;\/b&gt;/);
  assert.match(filled.text, /<b>&<\/b>/);
  const update = render(TEMPLATES.update, { SUBJECT: 'S', ITEMS_HTML: '<li>x</li>', ITEMS_TEXT: '- x' }, { rawHtml: ['ITEMS_HTML'] });
  assert.match(update.html, /<li>x<\/li>/);
  assert.match(update.html, /\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.equal(update.subject, 'S');
  assert.deepEqual(requiredKeys(TEMPLATES.message), ['MESSAGE']);
  for (const template of Object.values(TEMPLATES)) {
    const used = new Set([...`${template.subject}${template.html}${template.text}`.matchAll(/\{\{\{([A-Z0-9_]+)\}\}\}/g)].map((match) => match[1]));
    used.delete('RESEND_UNSUBSCRIBE_URL');
    assert.deepEqual([...used].sort(), template.variables.map((item) => item.key).sort(), template.alias);
    assert.ok(template.variables.length <= 50 && template.alias.length <= 50);
  }
});
