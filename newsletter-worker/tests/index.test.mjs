import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { BROADCAST_PREFIX, broadcastName, signToken, topicMap, updateBody, verifyToken, verifyWebhook } from '../index.mjs';
import { PROJECTS, TEMPLATES, projectList, projectSection, render, requiredKeys } from '../templates.mjs';

const environment = (overrides = {}) => ({
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  NEWSLETTER_TOPICS: { flinstone: 'topic-flinstone', keyquorum: 'topic-keyquorum', qpu: 'topic-qpu', 'homework-central': 'topic-hc' },
  ...overrides,
});

const base = 'https://newsletter.example';
const subscribeRequest = (body = { email: 'Reader@Example.com', token: 'turnstile' }, origin = 'https://bailey-forbes.com') =>
  new Request(`${base}/api/newsletter/subscribe`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

/**
 * A stand-in for Turnstile and the parts of the Resend API the Worker uses.
 * `resend` maps "METHOD /path" (path without query) to a status or a body.
 */
function mockProviders(t, { verification = { success: true, hostname: 'bailey-forbes.com', action: 'contact' }, resend = {}, broadcasts = [] } = {}) {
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

test('Turnstile must pass for this site and the shared email action', async (t) => {
  for (const verification of [{ success: false }, { success: true, hostname: 'evil.example', action: 'contact' }, { success: true, hostname: 'bailey-forbes.com', action: 'newsletter' }, { success: true, hostname: 'bailey-forbes.com', action: 'login' }]) {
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
  assert.match((await response.clone().json()).message, /spam folder/);
  const sent = resendCalls(calls);
  assert.deepEqual(sent.map((call) => call.route), ['POST /emails']);
  assert.deepEqual(sent[0].body.to, ['reader@example.com']);
  assert.match(sent[0].options.headers['Idempotency-Key'], /^newsletter-confirm\/[0-9a-f]{32}\/[0-9a-f]{8}\/\d+$/);
  assert.match(sent[0].body.text, /releases of every one of Bailey Forbes's projects/);
  assert.ok(!sent[0].options.headers['Idempotency-Key'].includes('reader'), 'the key does not name the address');
});

test('repeat sign-ups in one window send an identical email under one key', async (t) => {
  // The clock stands still inside one cooldown window, so both sign-ups share it.
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 7, 12, 1) });
  const calls = mockProviders(t);
  const env = environment();
  const first = await (await worker.fetch(subscribeRequest(), env)).json();
  const again = await worker.fetch(subscribeRequest(), env);
  assert.deepEqual(await again.json(), first, 'the same answer, whatever the address state');
  const [a, b] = resendCalls(calls);
  assert.equal(a.options.headers['Idempotency-Key'], b.options.headers['Idempotency-Key']);
  assert.deepEqual(a.body, b.body);
});

test('a refused confirmation email is reported; one still in flight asks the visitor to retry if it does not come', async (t) => {
  mockProviders(t, { resend: { 'POST /emails': 422 } });
  assert.equal((await worker.fetch(subscribeRequest(), environment())).status, 502);
  t.mock.restoreAll();
  const refusal = (name) => (url) => (String(url).startsWith('https://api.resend.com')
    ? Response.json({ statusCode: 409, name, message: 'mock' }, { status: 409 })
    : Response.json({ success: true, hostname: 'bailey-forbes.com', action: 'contact' }));
  t.mock.method(globalThis, 'fetch', async (url) => refusal('concurrent_idempotent_requests')(url));
  const inFlight = await worker.fetch(subscribeRequest(), environment());
  assert.equal(inFlight.status, 202);
  assert.match((await inFlight.json()).message, /try again/);
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async (url) => refusal('invalid_idempotent_request')(url));
  assert.equal((await worker.fetch(subscribeRequest(), environment())).status, 502);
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
  const everyTopic = ['topic-flinstone', 'topic-keyquorum', 'topic-qpu', 'topic-hc'].map((id) => ({ id, subscription: 'opt_in' }));
  assert.deepEqual(create.body, { email: 'reader@example.com', unsubscribed: false, segments: [{ id: 'segment-1' }], topics: everyTopic });
  const welcome = resendCalls(calls).at(-1);
  assert.equal(welcome.route, 'POST /emails');
  assert.deepEqual(welcome.body.to, ['reader@example.com']);
  assert.match(welcome.body.subject, /You are subscribed/);
  assert.match(welcome.options.headers['Idempotency-Key'], /^newsletter-welcome\/[0-9a-f]{32}\/[0-9a-f]{8}$/);
  const manage = welcome.body.text.match(/https:\/\/bailey-forbes\.com\/home\/#newsletter-manage=(\S+)/);
  assert.ok(manage, 'the welcome email links to the site in preferences mode');
  assert.equal((await verifyToken(env, manage[1], 'm'))?.e, 'reader@example.com');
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
  const calls = mockProviders(t, { resend: { 'GET /contacts/back%40example.com': { object: 'contact', unsubscribed: true } } });
  const response = await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env);
  assert.equal(response.status, 200);
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes, ['GET /contacts/back%40example.com', 'PATCH /contacts/back%40example.com/topics', 'PATCH /contacts/back%40example.com', 'POST /contacts/back%40example.com/segments/segment-1', 'POST /emails']);
  assert.deepEqual(resendCalls(calls)[2].body, { unsubscribed: false });
  assert.ok(resendCalls(calls)[1].body.every((topic) => topic.subscription === 'opt_in'), 'no choice means every project');
});

test('a 409 or 422 from the segment add counts only when the contact is in the segment', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'back@example.com', x: Math.floor(Date.now() / 1000) + 60 });
  const contact = { 'GET /contacts/back%40example.com': { object: 'contact', unsubscribed: true } };
  const segments = 'GET /contacts/back%40example.com/segments';
  for (const status of [409, 422]) {
    const add = { 'POST /contacts/back%40example.com/segments/segment-1': status };
    let calls = mockProviders(t, { resend: { ...contact, ...add, [segments]: { object: 'list', data: [{ id: 'segment-1' }] } } });
    assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 200);
    assert.ok(resendCalls(calls).some((call) => call.route === segments));
    t.mock.restoreAll();
    calls = mockProviders(t, { resend: { ...contact, ...add, [segments]: { object: 'list', data: [{ id: 'another' }] } } });
    assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 502);
    assert.ok(!resendCalls(calls).some((call) => call.route === 'POST /emails'), 'no welcome without the segment');
    t.mock.restoreAll();
    mockProviders(t, { resend: { ...contact, ...add, [segments]: 500 } });
    assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 502);
    t.mock.restoreAll();
  }
});

test('an existing contact whose choice cannot be saved is not made active', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'back@example.com', x: Math.floor(Date.now() / 1000) + 60 });
  const calls = mockProviders(t, { resend: { 'GET /contacts/back%40example.com': { object: 'contact', unsubscribed: true }, 'PATCH /contacts/back%40example.com/topics': 500 } });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, token), env)).status, 502);
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes, ['GET /contacts/back%40example.com', 'PATCH /contacts/back%40example.com/topics']);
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

test('send makes one broadcast per project, to that project\'s topic, with Resend\'s unsubscribe link', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(sendRequest([event, second]), environment());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Sent.', sent: [event.id, second.id], skipped: [], broadcasts: ['broadcast-new', 'broadcast-new'] });
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes, ['GET /broadcasts', 'POST /broadcasts', 'POST /broadcasts/broadcast-new/send', 'POST /broadcasts', 'POST /broadcasts/broadcast-new/send']);
  const [created, other] = resendCalls(calls).filter((call) => call.route === 'POST /broadcasts').map((call) => call.body);
  assert.equal(created.segment_id, 'segment-1');
  assert.equal(created.topic_id, 'topic-flinstone');
  assert.equal(other.topic_id, 'topic-keyquorum');
  assert.equal(created.name, await broadcastName([event]));
  assert.ok(!created.html.includes('KeyQuorum'), 'a project\'s email holds only that project');
  assert.match(created.html, /href="https:\/\/bailey-forbes\.com\/home\/#newsletter-form">Change which projects you get<\/a>/);
  assert.match(created.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.match(created.html, /href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/);
  assert.match(created.html, /<a [^>]*href="https:\/\/github\.com\/BPForbes\/Bailey-Forbes-Flinstone\/pull\/371">Promote develop to main<\/a>/);
  assert.match(created.html, /href="https:\/\/bailey-forbes\.com\/projects\/flinstone\/">Flinstone Kernel<\/a>/);
  assert.ok(!created.html.includes('>Source<'), 'no source link unless the event carries one');
  assert.ok(!JSON.stringify(created).includes('test-send-token'));
});

test('an event already in a sent broadcast is not announced again', async (t) => {
  const name = await broadcastName([event]);
  const calls = mockProviders(t, { broadcasts: [{ id: 'old', name, status: 'sent' }, { id: 'other', name: 'Spring sale', status: 'sent' }] });
  const env = environment();
  assert.deepEqual(await (await worker.fetch(sendRequest([event]), env)).json(), { message: 'Nothing new.', sent: [], skipped: [], broadcasts: [] });
  const mixed = await (await worker.fetch(sendRequest([event, second]), env)).json();
  assert.deepEqual(mixed.sent, [second.id]);
  const created = resendCalls(calls).find((call) => call.route === 'POST /broadcasts').body;
  assert.equal(created.name, await broadcastName([second]));
});

test('a draft left by a stopped run is sent instead of a second copy', async (t) => {
  const name = await broadcastName([event]);
  const detail = { object: 'broadcast', id: 'draft-1', segment_id: 'segment-1', topic_id: 'topic-flinstone', status: 'draft' };
  const calls = mockProviders(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': detail } });
  const response = await (await worker.fetch(sendRequest([event]), environment())).json();
  assert.deepEqual(response.broadcasts, ['draft-1']);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), ['GET /broadcasts', 'GET /broadcasts/draft-1', 'POST /broadcasts/draft-1/send']);
});

test('a draft made for another segment or topic is deleted and a new broadcast goes to the configured one', async (t) => {
  const name = await broadcastName([event]);
  for (const stale of [{ segment_id: 'segment-1', topic_id: 'topic-old' }, { segment_id: 'segment-old', topic_id: 'topic-flinstone' }]) {
    const calls = mockProviders(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': { object: 'broadcast', id: 'draft-1', status: 'draft', ...stale } } });
    const response = await (await worker.fetch(sendRequest([event]), environment())).json();
    assert.deepEqual(response.broadcasts, ['broadcast-new']);
    assert.deepEqual(resendCalls(calls).map((call) => call.route), ['GET /broadcasts', 'GET /broadcasts/draft-1', 'DELETE /broadcasts/draft-1', 'POST /broadcasts', 'POST /broadcasts/broadcast-new/send']);
    const created = resendCalls(calls).find((call) => call.route === 'POST /broadcasts').body;
    assert.equal(created.segment_id, 'segment-1');
    assert.equal(created.topic_id, 'topic-flinstone');
    t.mock.restoreAll();
  }
  const calls = mockProviders(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': 500 } });
  assert.equal((await worker.fetch(sendRequest([event]), environment())).status, 502);
  assert.ok(!resendCalls(calls).some((call) => call.route.endsWith('/send')), 'nothing sent when the draft cannot be read');
  t.mock.restoreAll();
  const stale = { object: 'broadcast', id: 'draft-1', status: 'draft', segment_id: 'segment-1', topic_id: 'topic-old' };
  const kept = mockProviders(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': stale, 'DELETE /broadcasts/draft-1': 500 } });
  assert.equal((await worker.fetch(sendRequest([event]), environment())).status, 502);
  assert.deepEqual(resendCalls(kept).map((call) => call.route), ['GET /broadcasts', 'GET /broadcasts/draft-1', 'DELETE /broadcasts/draft-1'], 'no second copy while the outdated draft is still there');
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

  // The published template is refused and the local copy is accepted: the sign-up succeeds.
  calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const body = options?.body ? JSON.parse(options.body) : undefined;
    calls.push({ url: String(url), route: `${options?.method ?? 'GET'} ${new URL(String(url)).pathname}`, options, body });
    if (String(url).includes('cloudflare')) return Response.json({ success: true, hostname: 'bailey-forbes.com', action: 'contact' });
    return body?.template ? Response.json({ message: 'mock' }, { status: 422 }) : Response.json({ id: 'ok' });
  });
  assert.equal((await worker.fetch(subscribeRequest(), env)).status, 200);
  sent = resendCalls(calls);
  assert.equal(sent.length, 2);
  assert.equal(sent[0].body.template.id, 'newsletter-confirm');
  assert.match(sent[0].body.template.variables.CONFIRM_URL, /\/newsletter\/confirm\?t=/);
  assert.match(sent[1].options.headers['Idempotency-Key'], /^newsletter-confirm\/[0-9a-f]{32}\/[0-9a-f]{8}\/\d+\/local$/);
  assert.match(sent[1].body.text, /\/newsletter\/confirm\?t=/);
  t.mock.restoreAll();

  // Both refused: the visitor is told the email could not be sent.
  calls = mockProviders(t, { resend: { 'POST /emails': 422 } });
  assert.equal((await worker.fetch(subscribeRequest(), env)).status, 502);
  assert.equal(resendCalls(calls).length, 2);
});

/** Keys kept declared for callers and already-published templates although the wording no longer uses them. */
const DECLARED_BUT_UNUSED = { 'newsletter-confirm': ['PROJECTS'], 'newsletter-welcome': ['PROJECTS'] };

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
    const unused = template.variables.map((item) => item.key).filter((key) => !used.has(key));
    assert.deepEqual([...used].filter((key) => !template.variables.some((item) => item.key === key)), [], `${template.alias} uses an undeclared key`);
    assert.deepEqual(unused, DECLARED_BUT_UNUSED[template.alias] ?? [], template.alias);
    assert.ok(template.variables.length <= 50 && template.alias.length <= 50);
  }
});

test('the update email has one section per project, with its page, source, version and summary', () => {
  const events = [
    { id: 'promotion:BPForbes/KeyQuorum#200', kind: 'promotion', project: 'keyquorum', title: 'Promote develop to main', href: 'https://github.com/BPForbes/KeyQuorum/pull/200', version: '1.4.0', summary: 'Relay <backups> & restore.', source: 'https://github.com/BPForbes/KeyQuorum' },
    { id: 'marked:BPForbes/KeyQuorum#201', kind: 'marked', project: 'keyquorum', title: 'Faster sync', href: 'https://github.com/BPForbes/KeyQuorum/pull/201', version: '1.4.0' },
    { id: 'major:flinstone:6.0.0', kind: 'major', project: 'flinstone', title: 'Version 6.0.0 released', href: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone', version: '6.0.0' },
  ];
  const body = updateBody(events);
  assert.equal(body.subject, 'Project updates: KeyQuorum, Flinstone Kernel');
  assert.equal((body.html.match(/<h2 /g) ?? []).length, 2);
  assert.ok(body.html.indexOf('KeyQuorum') < body.html.indexOf('Flinstone Kernel'));
  assert.match(body.html, /Version 1\.4\.0</);
  assert.match(body.html, /Relay &lt;backups&gt; &amp; restore\./);
  assert.ok(!body.html.includes('<backups>'));
  assert.match(body.html, /href="https:\/\/github\.com\/BPForbes\/KeyQuorum">Source</);
  assert.match(body.html, /Released to main/);
  assert.match(body.html, /New major version/);
  assert.match(body.html, /href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/);
  assert.match(body.text, /KeyQuorum \(version 1\.4\.0\)\n- Promote develop to main \[Released to main\]\n  Relay <backups> & restore\./);
  assert.match(body.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);

  assert.equal(updateBody([events[2]]).subject, 'Flinstone Kernel: Version 6.0.0 released');
  assert.equal(updateBody(events.slice(0, 2)).subject, 'KeyQuorum: 2 updates');
});

test('every portfolio project has a section style; an unknown one falls back to the home page', () => {
  for (const id of ['emr', 'homework-central', 'flinstone', 'keyquorum', 'qpu', 'mitm-lab']) {
    assert.ok(PROJECTS[id], id);
    assert.ok(PROJECTS[id].page.startsWith(`https://bailey-forbes.com/projects/${id}/`), id);
  }
  for (const info of Object.values(PROJECTS)) assert.equal('source' in info, false, 'repositories live in scripts/project-sources.mjs');
  const unknown = projectSection('new-thing', [{ title: 'T', href: 'https://bailey-forbes.com/' }]);
  assert.match(unknown.html, /href="https:\/\/bailey-forbes\.com\/home\/">new-thing</);
  assert.ok(!unknown.html.includes('>Source<'));
});

test('send keeps kind, version and summary, and refuses a bad version', async (t) => {
  const calls = mockProviders(t);
  const marked = { ...second, id: 'marked:BPForbes/KeyQuorum#9', kind: 'marked', version: '2.1.0', summary: 'One sentence.', source: 'https://github.com/BPForbes/KeyQuorum' };
  assert.equal((await worker.fetch(sendRequest([{ ...marked, version: 'not a version!' }]), environment())).status, 400);
  assert.equal((await worker.fetch(sendRequest([{ ...marked, source: 'https://evil.example/repo' }]), environment())).status, 400);
  const response = await worker.fetch(sendRequest([marked]), environment());
  assert.equal(response.status, 200);
  const created = resendCalls(calls).find((call) => call.route === 'POST /broadcasts').body;
  assert.match(created.html, /One sentence\./);
  assert.match(created.html, /Version 2\.1\.0/);
  assert.match(created.html, />Update</);
  assert.match(created.html, /href="https:\/\/github\.com\/BPForbes\/KeyQuorum">Source</);
});

// Svix's published test vector (docs.svix.com/receiving/verifying-payloads/how-manual).
const svixVector = {
  secret: 'whsec_plJ3nmyCDGBKInavdOK15jsl',
  id: 'msg_loFOjxBNrRLzqYUf',
  timestamp: '1731705121',
  body: '{"event_type":"ping","data":{"success":true}}',
  signature: 'v1,rAvfW3dJ/X/qxhsaXPOyyCGmRKsaKWcsNccKXlIktD0=',
};
const svixHeaders = (id, timestamp, signature) => new Headers({ 'svix-id': id, 'svix-timestamp': timestamp, 'svix-signature': signature });

/** A webhook secret for tests and a signer that matches verifyWebhook. */
const webhookSecret = `whsec_${Buffer.from('test-only-webhook-key-material-32').toString('base64')}`;
async function signedWebhook(event, { secret = webhookSecret, timestamp = String(Math.floor(Date.now() / 1000)) } = {}) {
  const body = JSON.stringify(event);
  const key = await crypto.subtle.importKey('raw', Buffer.from(secret.slice(6), 'base64'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const mac = Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`msg_1.${timestamp}.${body}`))).toString('base64');
  return new Request(`${base}/api/newsletter/resend-events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'svix-id': 'msg_1', 'svix-timestamp': timestamp, 'svix-signature': `v1,${mac}` },
    body,
  });
}
const unsubscribed = (overrides = {}) => ({
  type: 'contact.updated',
  created_at: '2026-12-04T17:00:00.000Z',
  data: { id: 'e169aa45-1ecf-4183-9955-b1499d5701d3', email: 'reader@example.com', segment_ids: ['segment-1'], unsubscribed: true, ...overrides },
});

test('webhook signatures follow Svix, including its published test vector', async () => {
  const { secret, id, timestamp, body, signature } = svixVector;
  const at = Number(timestamp);
  assert.equal(await verifyWebhook(secret, svixHeaders(id, timestamp, signature), body, at), true);
  assert.equal(await verifyWebhook(secret, svixHeaders(id, timestamp, `v1,bm9wZQ== ${signature}`), body, at), true);
  assert.equal(await verifyWebhook(secret, svixHeaders(id, timestamp, signature), `${body} `, at), false);
  assert.equal(await verifyWebhook(secret, svixHeaders('msg_other', timestamp, signature), body, at), false);
  assert.equal(await verifyWebhook(secret, svixHeaders(id, timestamp, signature.replace('v1', 'v2')), body, at), false);
  assert.equal(await verifyWebhook(secret, svixHeaders(id, timestamp, signature), body, at + 301), false);
  assert.equal(await verifyWebhook('not-a-secret', svixHeaders(id, timestamp, signature), body, at), false);
});

const contactId = 'e169aa45-1ecf-4183-9955-b1499d5701d3';
/** The contact and its segments as Resend answers now. */
const contactNow = ({ unsubscribed: now = true, segments = ['segment-1'] } = {}) => ({
  [`GET /contacts/${contactId}`]: { object: 'contact', id: contactId, email: 'reader@example.com', unsubscribed: now },
  [`GET /contacts/${contactId}/segments`]: { object: 'list', data: segments.map((id) => ({ id })) },
});

test('an unsubscribed newsletter contact is deleted from Resend', async (t) => {
  const calls = mockProviders(t, { resend: contactNow() });
  const response = await worker.fetch(await signedWebhook(unsubscribed()), environment({ RESEND_WEBHOOK_SECRET: webhookSecret }));
  assert.equal(response.status, 200);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), [`GET /contacts/${contactId}`, `GET /contacts/${contactId}/segments`, `DELETE /contacts/${contactId}`]);
});

test('a contact that confirmed again after unsubscribing is kept, whatever the delivery says', async (t) => {
  const calls = mockProviders(t, { resend: contactNow({ unsubscribed: false }) });
  const response = await worker.fetch(await signedWebhook(unsubscribed()), environment({ RESEND_WEBHOOK_SECRET: webhookSecret }));
  assert.equal(response.status, 200);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), [`GET /contacts/${contactId}`]);
});

test('the segments are read now, not taken from the delivery', async (t) => {
  const calls = mockProviders(t, { resend: contactNow({ segments: ['another'] }) });
  const response = await worker.fetch(await signedWebhook(unsubscribed()), environment({ RESEND_WEBHOOK_SECRET: webhookSecret }));
  assert.equal(response.status, 200);
  assert.ok(!resendCalls(calls).some((call) => call.route.startsWith('DELETE')));
});

test('a contact that cannot be read is not deleted, and one already gone counts as deleted', async (t) => {
  const env = environment({ RESEND_WEBHOOK_SECRET: webhookSecret });
  let calls = mockProviders(t, { resend: { [`GET /contacts/${contactId}`]: 500 } });
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed()), env)).status, 502);
  assert.ok(!resendCalls(calls).some((call) => call.route.startsWith('DELETE')));
  t.mock.restoreAll();
  calls = mockProviders(t, { resend: { [`GET /contacts/${contactId}`]: 404 } });
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed()), env)).status, 200);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), [`GET /contacts/${contactId}`]);
});

test('the webhook deletes nothing unless signed, configured and about an unsubscribed newsletter contact', async (t) => {
  const calls = mockProviders(t);
  const env = environment({ RESEND_WEBHOOK_SECRET: webhookSecret });
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed()), environment())).status, 503);
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed(), { secret: `whsec_${Buffer.from('another-key').toString('base64')}` }), env)).status, 401);
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed(), { timestamp: '1000' }), env)).status, 401);
  assert.equal((await worker.fetch(new Request(`${base}/api/newsletter/resend-events`), env)).status, 405);
  for (const event of [
    unsubscribed({ unsubscribed: false }),
    { ...unsubscribed(), type: 'contact.created' },
    unsubscribed({ segment_ids: ['some-other-segment'] }),
  ]) {
    assert.equal((await worker.fetch(await signedWebhook(event), env)).status, 200);
  }
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed({ id: '../broadcasts' })), env)).status, 400);
  assert.deepEqual(resendCalls(calls), []);
});

test('a failed delete asks Resend to retry; a contact already gone counts as deleted', async (t) => {
  const env = environment({ RESEND_WEBHOOK_SECRET: webhookSecret });
  const route = `DELETE /contacts/${contactId}`;
  mockProviders(t, { resend: { ...contactNow(), [route]: 500 } });
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed()), env)).status, 502);
  t.mock.restoreAll();
  mockProviders(t, { resend: { ...contactNow(), [route]: 404 } });
  assert.equal((await worker.fetch(await signedWebhook(unsubscribed()), env)).status, 200);
});

test('without segment_ids in the delivery, the contact\'s segments are read before deleting', async (t) => {
  const env = environment({ RESEND_WEBHOOK_SECRET: webhookSecret });
  const id = 'e169aa45-1ecf-4183-9955-b1499d5701d3';
  const event = unsubscribed({ segment_ids: undefined });
  let calls = mockProviders(t, { resend: { ...contactNow(), [`GET /contacts/${id}/segments`]: { object: 'list', data: [{ id: 'segment-1', name: 'General' }] } } });
  assert.equal((await worker.fetch(await signedWebhook(event), env)).status, 200);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), [`GET /contacts/${id}`, `GET /contacts/${id}/segments`, `DELETE /contacts/${id}`]);
  t.mock.restoreAll();
  calls = mockProviders(t, { resend: { ...contactNow(), [`GET /contacts/${id}/segments`]: { object: 'list', data: [{ id: 'another' }] } } });
  assert.equal((await worker.fetch(await signedWebhook(event), env)).status, 200);
  assert.deepEqual(resendCalls(calls).map((call) => call.route), [`GET /contacts/${id}`, `GET /contacts/${id}/segments`]);
  t.mock.restoreAll();
  mockProviders(t, { resend: { ...contactNow(), [`GET /contacts/${id}/segments`]: 500 } });
  assert.equal((await worker.fetch(await signedWebhook(event), env)).status, 502);
});

test('the topic map keeps known projects with well-formed ids, from an object or JSON text', () => {
  assert.deepEqual([...topicMap({ NEWSLETTER_TOPICS: { qpu: 'q-1', flinstone: 'f-1', nope: 'x', keyquorum: 'bad id' } })], [['flinstone', 'f-1'], ['qpu', 'q-1']]);
  assert.deepEqual([...topicMap({ NEWSLETTER_TOPICS: '{"qpu":"q-1"}' })], [['qpu', 'q-1']]);
  assert.equal(topicMap({ NEWSLETTER_TOPICS: 'not json' }).size, 0);
  assert.equal(topicMap({}).size, 0);
});

test('without project topics, sign-ups and sends are refused', async (t) => {
  const calls = mockProviders(t);
  const env = environment({ NEWSLETTER_TOPICS: {} });
  assert.equal((await worker.fetch(subscribeRequest(), env)).status, 503);
  assert.equal((await worker.fetch(sendRequest([event]), env)).status, 503);
  assert.equal(calls.length, 0);
});

test('a sign-up narrowed to some projects confirms exactly those', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  const response = await worker.fetch(subscribeRequest({ email: 'reader@example.com', token: 'turnstile', projects: ['qpu', 'keyquorum', 'qpu'] }), env);
  assert.equal(response.status, 200);
  const email = resendCalls(calls)[0];
  assert.match(email.body.text, /releases of KeyQuorum and QPU\./);
  const link = confirmLink(email);
  assert.match(await (await worker.fetch(new Request(link), env)).text(), /releases of KeyQuorum and QPU/);
  await worker.fetch(formPost(`${base}/newsletter/confirm`, link.searchParams.get('t')), env);
  const create = resendCalls(calls).find((call) => call.route === 'POST /contacts');
  assert.deepEqual(create.body.topics, [
    { id: 'topic-flinstone', subscription: 'opt_out' },
    { id: 'topic-keyquorum', subscription: 'opt_in' },
    { id: 'topic-qpu', subscription: 'opt_in' },
    { id: 'topic-hc', subscription: 'opt_out' },
  ]);
  assert.match(resendCalls(calls).at(-1).body.text, /releases of KeyQuorum and QPU/);
});

test('a sign-up with no project, an unknown one or one without a topic is refused', async (t) => {
  for (const projects of [[], ['nope'], ['emr'], 'qpu']) {
    const calls = mockProviders(t);
    assert.equal((await worker.fetch(subscribeRequest({ email: 'a@example.com', token: 'turnstile', projects }), environment())).status, 400);
    assert.equal(resendCalls(calls).length, 0);
    t.mock.restoreAll();
  }
});

test('different choices in one window each get their own confirmation', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  await worker.fetch(subscribeRequest({ email: 'a@example.com', token: 'turnstile', projects: ['qpu'] }), env);
  await worker.fetch(subscribeRequest({ email: 'a@example.com', token: 'turnstile' }), env);
  const [a, b] = resendCalls(calls);
  assert.notEqual(a.options.headers['Idempotency-Key'], b.options.headers['Idempotency-Key']);
});

test('projectList joins names for a sentence', () => {
  assert.equal(projectList(['qpu']), 'QPU');
  assert.equal(projectList(['keyquorum', 'qpu']), 'KeyQuorum and QPU');
  assert.equal(projectList(['flinstone', 'keyquorum', 'qpu']), 'Flinstone Kernel, KeyQuorum and QPU');
});

const preferencesRequest = (body, origin = 'https://bailey-forbes.com') =>
  new Request(`${base}/api/newsletter/preferences`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const manageToken = (env, email = 'reader@example.com') => signToken(env, { p: 'm', e: email, x: Math.floor(Date.now() / 1000) + 600 });

test('preferences need the site\'s origin and a live preferences token', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  const token = await manageToken(env);
  assert.equal((await worker.fetch(preferencesRequest({ t: token, action: 'read' }, 'https://evil.example'), env)).status, 403);
  assert.equal((await worker.fetch(preferencesRequest({ t: 'not-a-token', action: 'read' }), env)).status, 400);
  const confirmOnly = await signToken(env, { p: 'c', e: 'reader@example.com', x: Math.floor(Date.now() / 1000) + 600 });
  assert.equal((await worker.fetch(preferencesRequest({ t: confirmOnly, action: 'delete' }), env)).status, 400, 'a confirmation link cannot manage');
  const expired = await signToken(env, { p: 'm', e: 'reader@example.com', x: 1 });
  assert.equal((await worker.fetch(preferencesRequest({ t: expired, action: 'delete' }), env)).status, 400);
  assert.equal(resendCalls(calls).length, 0);
});

test('reading preferences reports the address and its projects; unset topics count as on', async (t) => {
  const env = environment();
  mockProviders(t, { resend: {
    'GET /contacts/reader%40example.com': { object: 'contact', id: 'c-1' },
    'GET /contacts/reader%40example.com/topics': { data: [{ id: 'topic-flinstone', subscription: 'opt_out' }, { id: 'topic-qpu', subscription: 'opt_in' }] },
  } });
  const response = await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'read' }), env);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.email, 'reader@example.com');
  assert.deepEqual(body.projects, ['keyquorum', 'qpu', 'homework-central']);
  assert.equal(body.all, false);
});

test('reading preferences for an address no longer subscribed says so', async (t) => {
  const env = environment();
  mockProviders(t);
  assert.equal((await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'read' }), env)).status, 404);
});

test('saving preferences sets exactly the chosen topics, or every one', async (t) => {
  const env = environment();
  const token = await manageToken(env);
  const calls = mockProviders(t);
  const narrowed = await worker.fetch(preferencesRequest({ t: token, action: 'save', projects: ['flinstone'] }), env);
  assert.equal(narrowed.status, 200);
  assert.match((await narrowed.json()).message, /releases of Flinstone Kernel/);
  const patch = resendCalls(calls).at(-1);
  assert.equal(patch.route, 'PATCH /contacts/reader%40example.com/topics');
  assert.deepEqual(patch.body.map((topic) => topic.subscription), ['opt_in', 'opt_out', 'opt_out', 'opt_out']);
  const everything = await (await worker.fetch(preferencesRequest({ t: token, action: 'save' }), env)).json();
  assert.equal(everything.all, true);
  assert.ok(resendCalls(calls).at(-1).body.every((topic) => topic.subscription === 'opt_in'));
  assert.equal((await worker.fetch(preferencesRequest({ t: token, action: 'save', projects: ['emr'] }), env)).status, 400);
});

test('removing an address deletes the contact; one already gone counts as removed', async (t) => {
  const env = environment();
  let calls = mockProviders(t);
  assert.equal((await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'delete' }), env)).status, 200);
  assert.equal(resendCalls(calls).at(-1).route, 'DELETE /contacts/reader%40example.com');
  t.mock.restoreAll();
  calls = mockProviders(t, { resend: { 'DELETE /contacts/reader%40example.com': 404 } });
  assert.equal((await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'delete' }), env)).status, 200);
  t.mock.restoreAll();
  mockProviders(t, { resend: { 'DELETE /contacts/reader%40example.com': 500 } });
  assert.equal((await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'delete' }), env)).status, 502);
});

test('preferences are rate limited per client', async (t) => {
  const calls = mockProviders(t);
  const env = environment({ NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: false }) } });
  assert.equal((await worker.fetch(preferencesRequest({ t: await manageToken(env), action: 'read' }), env)).status, 429);
  assert.equal(calls.length, 0);
});

test('a project without a topic is skipped and reported, not mailed to everyone', async (t) => {
  const calls = mockProviders(t);
  const emr = { id: 'marked:emr:1', project: 'emr', title: 'EMR note', href: 'https://bailey-forbes.com/projects/emr/' };
  const body = await (await worker.fetch(sendRequest([emr, event]), environment())).json();
  assert.deepEqual(body.sent, [event.id]);
  assert.deepEqual(body.skipped, [emr.id]);
  assert.equal(resendCalls(calls).filter((call) => call.route === 'POST /broadcasts').length, 1);
});

test('a failed project stops the run and reports what already went out', async (t) => {
  let created = 0;
  const calls = mockProviders(t);
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const route = `${options?.method ?? 'GET'} ${new URL(String(url)).pathname}`;
    calls.push({ route });
    if (route === 'GET /broadcasts') return Response.json({ data: [], has_more: false });
    if (route === 'POST /broadcasts') { created += 1; return created === 1 ? Response.json({ id: 'b-1' }) : Response.json({ message: 'no' }, { status: 422 }); }
    return Response.json({ id: 'ok' });
  });
  const response = await worker.fetch(sendRequest([event, second]), environment());
  assert.equal(response.status, 502);
  const body = await response.json();
  assert.deepEqual(body.sent, [event.id]);
  assert.deepEqual(body.broadcasts, ['b-1']);
});

test('a welcome sent by hand gets a preferences link', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(emailRequest({ to: 'Reader@example.com', template: 'welcome' }), environment());
  assert.equal(response.status, 200);
  assert.match(resendCalls(calls)[0].body.text, /#newsletter-manage=/);
});

const article = 'https://bailey-forbes.com/projects/flinstone/releases/5.3.0/';
const picture = { src: `${article}after.gif`, still: `${article}after.png`, alt: 'The Flinstone Kernel lab terminal.', width: 600, height: 400 };

test('send keeps a release article and its picture, and refuses ones from anywhere else', async (t) => {
  const calls = mockProviders(t);
  const bad = [
    { ...event, article: 'https://evil.example/projects/flinstone/releases/5.3.0/' },
    { ...event, article: 'https://bailey-forbes.com/home/' },
    { ...event, article, image: { ...picture, src: 'https://evil.example/after.gif' } },
    { ...event, article, image: { ...picture, still: `${article}after.gif` } },
    { ...event, article, image: { ...picture, width: 0 } },
    { ...event, article, image: { ...picture, alt: '' } },
    { ...event, article, image: 'after.png' },
  ];
  for (const item of bad) assert.equal((await worker.fetch(sendRequest([item]), environment())).status, 400, JSON.stringify(item));
  const response = await worker.fetch(sendRequest([{ ...event, article, image: picture }]), environment());
  assert.equal(response.status, 200);
  const created = resendCalls(calls).find((call) => call.route === 'POST /broadcasts').body;
  assert.match(created.html, /<a [^>]*href="https:\/\/bailey-forbes\.com\/projects\/flinstone\/releases\/5\.3\.0\/">Read what changed<\/a>/);
  assert.match(created.html, /src="https:\/\/bailey-forbes\.com\/projects\/flinstone\/releases\/5\.3\.0\/after\.gif"/);
  assert.match(created.text, /Read what changed: https:\/\/bailey-forbes\.com\/projects\/flinstone\/releases\/5\.3\.0\//);
});

test('the release picture is scaled to the email, linked to the article, and still for Outlook', () => {
  const { html, text } = projectSection('flinstone', [{ ...event, article, image: { ...picture, width: 1200, height: 800 } }], { lead: true });
  assert.match(html, /<!--\[if mso\]><img src="[^"]+after\.png"[^>]* width="528" height="352"/);
  assert.match(html, /<!--\[if !mso\]><!--><img src="[^"]+after\.gif" alt="The Flinstone Kernel lab terminal\." width="528" height="352"/);
  assert.match(html, /<a href="https:\/\/bailey-forbes\.com\/projects\/flinstone\/releases\/5\.3\.0\/"><!--\[if mso\]>/);
  assert.ok(html.indexOf('after.gif') < html.indexOf('Read what changed'), 'the picture comes before the button');
  assert.ok(!text.includes('after.gif'), 'the text version links the article, not the picture');

  const stillOnly = projectSection('keyquorum', [{ ...second, image: { src: 'https://bailey-forbes.com/projects/keyquorum/releases/2.0.0/after.png', alt: 'The KeyQuorum Lab.', width: 300, height: 200 } }], { lead: true });
  assert.ok(!stillOnly.html.includes('[if mso]'), 'a PNG needs no Outlook fallback');
  assert.match(stillOnly.html, /width="300" height="200"/);
  assert.ok(!stillOnly.html.includes('Read what changed'), 'no button without an article');

  const plain = projectSection('flinstone', [event], { lead: true });
  assert.ok(!plain.html.includes('<img') && !plain.html.includes('Read what changed'));
});

const file = { subject: 'Release 1', html: '<h1>Release 1</h1><p>Hello</p>', text: 'Release 1\n\nHello' };
const fileEvent = { id: 'file:BPForbes/KeyQuorum#0a1b2c3d4e5f6a7b', project: 'keyquorum', title: 'Release 1', kind: 'marked', href: 'https://github.com/BPForbes/KeyQuorum/blob/main/newsletter.html', article: 'https://bailey-forbes.com/projects/keyquorum/releases/2.0.0/', file };

test('a newsletter file is sent in the shared frame, as a broadcast of its own', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(sendRequest([fileEvent, second]), environment());
  assert.equal(response.status, 200);
  const [created, other] = resendCalls(calls).filter((call) => call.route === 'POST /broadcasts').map((call) => call.body);
  assert.equal(created.subject, 'Release 1');
  assert.equal(created.topic_id, 'topic-keyquorum');
  assert.equal(created.name, await broadcastName([fileEvent]));
  assert.match(created.html, /class="mark-light"[\s\S]*href="https:\/\/bailey-forbes\.com\/projects\/keyquorum\/releases\/2\.0\.0\/"[^>]*>Read on the web<\/a>[\s\S]*<h1>Release 1<\/h1><p>Hello<\/p>/);
  assert.equal(created.html.match(/href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/g).length, 1);
  assert.match(created.text, /^Read on the web: https:\S+\n\nRelease 1\n\nHello\n\n[\s\S]*Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.equal(other.topic_id, 'topic-keyquorum');
  assert.ok(!other.html.includes('<p>Hello</p>'));
});

test('a newsletter file the checks refuse sends nothing', async (t) => {
  const calls = mockProviders(t);
  for (const bad of [{ html: '<script>1</script>' }, { html: '<a href="http://x.y">a</a>' }, { subject: '' }, { subject: 'a\nb' }, { text: '' }, { html: '<p>{{{FIRST_NAME}}}</p>' }]) {
    const response = await worker.fetch(sendRequest([{ ...fileEvent, file: { ...file, ...bad } }]), environment());
    assert.equal(response.status, 400, JSON.stringify(bad));
  }
  assert.equal(calls.length, 0);
});
