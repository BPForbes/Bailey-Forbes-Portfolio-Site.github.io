import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.mjs';
import { plain } from './email-test-helpers.mjs';

const environment = () => ({
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  NEWSLETTER_TOPICS: { flinstone: 'topic-flinstone', keyquorum: 'topic-keyquorum', qpu: 'topic-qpu', 'homework-central': 'topic-hc' },
});

function mockFetch(t) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(String(url));
    calls.push({ route: `${options?.method ?? 'GET'} ${target.pathname}`, host: target.hostname, body: options?.body ? JSON.parse(options.body) : undefined });
    if (target.hostname.includes('cloudflare')) return Response.json({ success: true, hostname: 'bailey-forbes.com', action: 'contact' });
    if ((options?.method ?? 'GET') === 'GET' && target.pathname.startsWith('/contacts/')) return Response.json({ message: 'none' }, { status: 404 });
    return Response.json({ id: 'ok' });
  });
  return calls;
}
const sentEmails = (calls) => calls.filter((call) => call.route === 'POST /emails').map((call) => call.body);
const subscribe = (projects) => new Request('https://newsletter.example/api/newsletter/subscribe', {
  method: 'POST',
  headers: { Origin: 'https://bailey-forbes.com', 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: 'reader@example.com', token: 'turnstile', ...(projects ? { projects } : {}) }),
});

test('the Worker\'s confirm and welcome sends say what they said before, for every project and for some', async (t) => {
  for (const [projects, words] of [[undefined, 'releases of every one of Bailey Forbes\'s projects'], [['qpu', 'keyquorum'], 'releases of KeyQuorum and QPU']]) {
    const env = environment();
    const calls = mockFetch(t);
    assert.equal((await worker.fetch(subscribe(projects), env)).status, 200);
    const [confirm] = sentEmails(calls);
    assert.ok(confirm.text.includes(`about ${words}.`));
    assert.ok(plain(confirm.html).includes(`about ${words}.`));
    const link = new URL(confirm.text.match(/https:\S+\/newsletter\/confirm\?t=\S+/)[0]);
    await worker.fetch(new Request(`https://newsletter.example/newsletter/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `t=${encodeURIComponent(link.searchParams.get('t'))}` }), env);
    const welcome = sentEmails(calls).at(-1);
    assert.ok(welcome.text.includes(`about ${words}. Emails go out only when something changes`));
    assert.ok(plain(welcome.html).includes(`about ${words}. Emails go out only when something changes`));
    t.mock.restoreAll();
  }
});

test('with Resend templates on, the Worker always passes UPDATES (and PROJECTS only when some are chosen)', async (t) => {
  const env = { ...environment(), NEWSLETTER_RESEND_TEMPLATES: 'on' };
  const calls = mockFetch(t);
  await worker.fetch(subscribe(), env);
  await worker.fetch(subscribe(['qpu']), env);
  const [all, some] = sentEmails(calls).map((body) => body.template.variables);
  assert.equal(all.UPDATES, 'releases of every one of Bailey Forbes\'s projects');
  assert.ok(!('PROJECTS' in all));
  assert.deepEqual([some.PROJECTS, some.UPDATES], ['QPU', 'releases of QPU']);
});

test('the direct route accepts UPDATES for the welcome email', async (t) => {
  const calls = mockFetch(t);
  const request = (variables) => new Request('https://newsletter.example/api/newsletter/email', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-send-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: 'reader@example.com', template: 'welcome', variables }),
  });
  assert.equal((await worker.fetch(request({ PREFERENCES_URL: 'https://x.test/p', UPDATES: 'releases of QPU <b>' }), environment())).status, 200);
  const [sent] = sentEmails(calls);
  assert.ok(sent.text.includes('about releases of QPU <b>. Emails'));
  assert.ok(sent.html.includes('about releases of QPU &lt;b&gt;. Emails'));
});

test('the direct route words UPDATES from PROJECTS when only PROJECTS is given', async (t) => {
  const calls = mockFetch(t);
  const request = new Request('https://newsletter.example/api/newsletter/email', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-send-token', 'Content-Type': 'application/json' },
    body: JSON.stringify({ to: 'reader@example.com', template: 'welcome', variables: { PREFERENCES_URL: 'https://x.test/p', PROJECTS: 'QPU' } }),
  });
  assert.equal((await worker.fetch(request, environment())).status, 200);
  assert.ok(sentEmails(calls)[0].text.includes('about releases of QPU. Emails'));
});
