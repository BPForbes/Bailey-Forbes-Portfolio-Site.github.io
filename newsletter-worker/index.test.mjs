import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { signToken, verifyToken } from './index.mjs';

// A small D1 stand-in over Node's SQLite, with the same schema the Worker uses.
function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
  const statement = (sql, values = []) => ({
    bind: (...next) => statement(sql, next),
    run: async () => ({ meta: { changes: Number(db.prepare(sql).run(...values).changes) } }),
    first: async () => db.prepare(sql).get(...values) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...values) }),
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    batch: async (statements) => { db.exec('BEGIN'); try { for (const s of statements) await s.run(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; } },
  };
}

const environment = (overrides = {}) => ({
  DB: d1(),
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SIGNING_KEY: 'test-signing-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  ...overrides,
});

const base = 'https://newsletter.example';
const subscribeRequest = (body = { email: 'Reader@Example.com', token: 'turnstile' }, origin = 'https://bailey-forbes.com') =>
  new Request(`${base}/api/newsletter/subscribe`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

function mockProviders(t, { verification = { success: true, hostname: 'bailey-forbes.com', action: 'newsletter' }, resendOk = true } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url: String(url), options, body: options?.body ? JSON.parse(options.body) : undefined });
    if (String(url).includes('turnstile')) return Response.json(verification);
    return resendOk ? Response.json(String(url).endsWith('/batch') ? { data: [] } : { id: 'email-id' }) : Response.json({ message: 'nope' }, { status: 422 });
  });
  return calls;
}

const confirmLink = (call) => new URL(call.body.text.match(/https:\S+\/newsletter\/confirm\?t=\S+/)[0]);
const formPost = (url, token, extra = '') =>
  new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: token ? `t=${encodeURIComponent(token)}${extra}` : extra });

test('tokens are bound to purpose, signature and expiry', async () => {
  const env = environment();
  const token = await signToken(env, { p: 'c', e: 'a@example.com', x: 2000 });
  assert.equal((await verifyToken(env, token, 'c', 1000))?.e, 'a@example.com');
  assert.equal(await verifyToken(env, token, 'u', 1000), undefined);
  assert.equal(await verifyToken(env, token, 'c', 3000), undefined);
  assert.equal(await verifyToken({ ...env, NEWSLETTER_SIGNING_KEY: 'another-key-entirely-for-tests' }, token, 'c', 1000), undefined);
  const [body, signature] = token.split('.');
  assert.equal(await verifyToken(env, `${body}x.${signature}`, 'c', 1000), undefined);
});

test('sign-up fails closed and refuses foreign origins without calling providers', async (t) => {
  const calls = mockProviders(t);
  assert.equal((await worker.fetch(subscribeRequest(), {})).status, 503);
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
    const env = environment();
    const calls = mockProviders(t, { verification });
    assert.equal((await worker.fetch(subscribeRequest(), env)).status, 400);
    assert.equal(calls.length, 1);
    assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM subscribers').get().n, 0);
    t.mock.restoreAll();
  }
});

test('confirmed opt-in: nothing is confirmed until the button is pressed', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  const response = await worker.fetch(subscribeRequest(), env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://bailey-forbes.com');
  assert.deepEqual(calls[1].body.to, ['reader@example.com']);
  assert.equal(env.DB.raw.prepare('SELECT status FROM subscribers').get().status, 'pending');

  const link = confirmLink(calls[1]);
  const page = await worker.fetch(new Request(link), env);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<button type="submit">Confirm subscription<\/button>/);
  assert.equal(env.DB.raw.prepare('SELECT status FROM subscribers').get().status, 'pending', 'a GET (mail scanner) confirms nothing');

  const confirmed = await worker.fetch(formPost(`${base}/newsletter/confirm`, link.searchParams.get('t')), env);
  assert.equal(confirmed.status, 200);
  assert.equal(env.DB.raw.prepare('SELECT status FROM subscribers').get().status, 'confirmed');
});

test('the sign-up answer does not reveal whether an address is subscribed', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  const first = await (await worker.fetch(subscribeRequest(), env)).json();
  await worker.fetch(formPost(`${base}/newsletter/confirm`, confirmLink(calls[1]).searchParams.get('t')), env);
  const again = await worker.fetch(subscribeRequest(), env);
  assert.equal(again.status, 200);
  assert.deepEqual(await again.json(), first);
  assert.equal(calls.filter((call) => call.url.includes('resend')).length, 1, 'no second email to a confirmed address');
});

test('a failed confirmation email stores nothing', async (t) => {
  const env = environment();
  mockProviders(t, { resendOk: false });
  assert.equal((await worker.fetch(subscribeRequest(), env)).status, 502);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM subscribers').get().n, 0);
});

test('expired or forged links change nothing', async () => {
  const env = environment();
  const expired = await signToken(env, { p: 'c', e: 'a@example.com', x: 1 });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/confirm`, expired), env)).status, 400);
  const wrongPurpose = await signToken(env, { p: 'c', e: 'a@example.com', x: 0 });
  assert.equal((await worker.fetch(formPost(`${base}/newsletter/unsubscribe`, wrongPurpose), env)).status, 400);
});

async function confirmedSubscribers(env, emails) {
  const stamp = new Date().toISOString();
  for (const email of emails) env.DB.raw.prepare("INSERT INTO subscribers VALUES (?, 'confirmed', ?, ?, ?)").run(email, stamp, stamp, stamp);
}

const sendRequest = (events, token = 'test-send-token') =>
  new Request(`${base}/api/newsletter/send`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ events }) });
const event = { id: 'promotion:BPForbes/Bailey-Forbes-Flinstone#371', project: 'flinstone', title: 'Promote develop to main', href: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/371' };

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

test('send emails confirmed subscribers once, with a working unsubscribe in every email', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  await confirmedSubscribers(env, ['a@example.com', 'b@example.com']);
  env.DB.raw.prepare("INSERT INTO subscribers VALUES ('pending@example.com', 'pending', 'x', 'x', NULL)").run();

  const first = await worker.fetch(sendRequest([event]), env);
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { message: 'Sent.', sent: [event.id], recipients: 2 });
  const batch = calls.find((call) => call.url.endsWith('/emails/batch'));
  assert.deepEqual(batch.body.map((email) => email.to[0]), ['a@example.com', 'b@example.com']);
  assert.ok(batch.options.headers['Idempotency-Key'].startsWith('newsletter-'));
  for (const email of batch.body) {
    assert.equal(email.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.match(email.text, /Unsubscribe: https:\S+\/newsletter\/unsubscribe\?t=/);
    assert.ok(!email.text.includes('test-send-token'));
  }

  const again = await worker.fetch(sendRequest([event]), env);
  assert.deepEqual(await again.json(), { message: 'Nothing new.', sent: [], recipients: 0 });
  assert.equal(calls.filter((call) => call.url.endsWith('/emails/batch')).length, 1);

  // RFC 8058 one-click: a POST to the List-Unsubscribe URL with the fixed body.
  const unsubscribeUrl = batch.body[0].headers['List-Unsubscribe'].slice(1, -1);
  const oneClick = await worker.fetch(formPost(unsubscribeUrl, '', 'List-Unsubscribe=One-Click'), env);
  assert.equal(oneClick.status, 200);
  assert.deepEqual(env.DB.raw.prepare('SELECT email FROM subscribers ORDER BY email').all().map((row) => row.email), ['b@example.com', 'pending@example.com']);
});

test('a refused batch marks nothing sent, so the next run retries', async (t) => {
  mockProviders(t, { resendOk: false });
  const env = environment();
  await confirmedSubscribers(env, ['a@example.com']);
  assert.equal((await worker.fetch(sendRequest([event]), env)).status, 502);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) AS n FROM sent_events').get().n, 0);
});

test('unknown paths are 404', async () => {
  assert.equal((await worker.fetch(new Request(`${base}/`), environment())).status, 404);
});
