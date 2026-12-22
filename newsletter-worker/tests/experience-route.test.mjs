import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { EXPERIENCE_PREFIX, broadcastName, experienceTopic } from '../index.mjs';

const base = 'https://newsletter.example';
const environment = (overrides = {}) => ({
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  NEWSLETTER_TOPICS: { flinstone: 'topic-flinstone', experience: 'topic-experience', 'role-baker-hill-intern': 'topic-baker', 'role-emr-client-project': 'topic-emr' },
  ...overrides,
});

/** A stand-in for Resend: broadcasts it lists, and the calls the Worker made. */
function mockResend(t, { broadcasts = [], resend = {} } = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(String(url));
    const route = `${options?.method ?? 'GET'} ${target.pathname}`;
    calls.push({ route, body: options?.body ? JSON.parse(options.body) : undefined });
    if (route in resend) return typeof resend[route] === 'number' ? Response.json({ message: 'mock' }, { status: resend[route] }) : Response.json(resend[route]);
    if (route === 'GET /broadcasts') return Response.json({ object: 'list', has_more: false, data: broadcasts });
    if (route === 'POST /broadcasts') return Response.json({ object: 'broadcast', id: 'broadcast-new' });
    return Response.json({ id: 'ok' });
  });
  return calls;
}

const request = (payload, token = 'test-send-token') => new Request(`${base}/api/newsletter/experience`, {
  method: 'POST',
  headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
  body: typeof payload === 'string' ? payload : JSON.stringify(payload),
});
const added = { id: 'experience:aaaaaaaaaaaa:role-baker-hill-intern:role-added', kind: 'role-added', roleId: 'role-baker-hill-intern', title: 'Software intern', org: 'Baker Hill', when: 'Summer 2024', bullets: ['Built a thing.'], href: 'https://bailey-forbes.com/home/#role-baker-hill-intern' };
const updated = { id: 'experience:bbbbbbbbbbbb:role-emr-client-project:role-updated', kind: 'role-updated', roleId: 'role-emr-client-project', title: 'EMR project', changes: { when: true }, when: '2025', href: 'https://bailey-forbes.com/home/#role-emr-client-project' };
const figures = { id: 'experience:cccccccccccc:figures:figures', kind: 'figures', title: 'Figures', figures: [{ label: 'Projects shipped', from: '5', to: '6' }], href: 'https://bailey-forbes.com/home/#experience' };
const status = async (payload, env = environment(), token) => (await worker.fetch(request(payload, token), env)).status;
const routes = (calls) => calls.map((call) => call.route);

test('experience needs POST, the bearer token and a configured Worker', async (t) => {
  const calls = mockResend(t);
  const env = environment();
  assert.equal((await worker.fetch(new Request(`${base}/api/newsletter/experience`), env)).status, 405);
  assert.equal(await status({ events: [added] }, env, 'wrong'), 401);
  assert.equal(await status({ events: [added] }, env, ''), 401);
  assert.equal(await status({ events: [added] }, { ...env, NEWSLETTER_SEND_TOKEN: undefined }), 503);
  assert.equal(await status({ events: [added] }, { ...env, RESEND_API_KEY: undefined }), 503);
  assert.equal(calls.length, 0);
});

test('experience refuses bad events and sends nothing', async (t) => {
  const calls = mockResend(t);
  const bad = [
    'not json', [], { events: [] }, { events: 'x' }, { events: [added, added] },
    { events: [{ ...added, id: 'has space' }] },
    { events: [{ ...added, kind: 'promotion' }] },
    { events: [{ ...added, title: '' }] },
    { events: [{ ...added, href: 'https://github.com/BPForbes/x' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com/projects/qpu/' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com.evil.example/home/' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com/home/ #x' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com/home/{{{RESEND_UNSUBSCRIBE_URL}}}' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com/home/\u0001x' }] },
    { events: [{ ...added, href: 'https://bailey-forbes.com/home/../x' }] },
    { events: [{ ...added, bullets: 'x' }] },
    { events: [{ ...added, bullets: [1] }] },
    { events: [{ ...added, org: 5 }] },
    { events: [{ ...added, roleId: 'Role X' }] },
    { events: [{ ...updated, changes: { when: 'yes' } }] },
    { events: [{ ...figures, figures: [] }] },
    { events: [{ ...figures, figures: [{ label: 'x' }] }] },
    { events: [{ ...figures, figures: undefined }] },
    { events: [added], note: 5 },
    { events: [added], resume: 'yes' },
  ];
  for (const payload of bad) assert.equal(await status(payload), 400, JSON.stringify(payload).slice(0, 80));
  assert.equal(calls.length, 0);
});

test('experience accepts fifty events and refuses fifty-one, without trimming', async (t) => {
  const make = (count) => Array.from({ length: count }, (_, i) => ({ ...added, id: `experience:${String(i).padStart(12, '0')}:role-x:role-added`, title: `Role ${i}` }));
  const calls = mockResend(t);
  assert.equal(await status({ events: make(51) }), 400);
  assert.equal(calls.length, 0);
  const response = await worker.fetch(request({ events: make(50) }), environment());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).sent.length, 50);
});

test('experience enforces the plain-text limits and cleans control characters', async (t) => {
  const calls = mockResend(t);
  const long = { ...added, title: `${'t'.repeat(300)}\n\u0000x`, org: 'o'.repeat(300), bullets: ['b'.repeat(600)] };
  assert.equal(await status({ events: [long], note: 'n'.repeat(500) }), 200);
  const created = calls.find((call) => call.route === 'POST /broadcasts').body;
  assert.ok(created.html.includes('t'.repeat(200)) && !created.html.includes('t'.repeat(201)));
  assert.ok(created.html.includes('o'.repeat(200)) && !created.html.includes('o'.repeat(201)));
  assert.ok(created.html.includes('b'.repeat(500)) && !created.html.includes('b'.repeat(501)));
  assert.ok(created.html.includes('n'.repeat(300)) && !created.html.includes('n'.repeat(301)));
  assert.ok(created.subject.length <= 200 && !/[\u0000-\u001f]/.test(created.subject));
});

test('experience sends one broadcast per role topic and one for figures, each named from its events', async (t) => {
  const calls = mockResend(t);
  const response = await worker.fetch(request({ events: [added, updated, figures], note: 'A <b>note</b>', resume: true }), environment({ NEWSLETTER_POSTAL_ADDRESS: 'PO Box 1' }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { message: 'Sent.', sent: [added.id, updated.id, figures.id], skipped: [], broadcasts: ['broadcast-new', 'broadcast-new', 'broadcast-new'] });
  assert.deepEqual(routes(calls), ['GET /broadcasts', ...Array(3).fill(['POST /broadcasts', 'POST /broadcasts/broadcast-new/send']).flat()]);
  const created = calls.filter((call) => call.route === 'POST /broadcasts').map((call) => call.body);
  assert.deepEqual(created.map((body) => body.topic_id), ['topic-baker', 'topic-emr', 'topic-experience']);
  assert.deepEqual(created.map((body) => body.name), await Promise.all([[added], [updated], [figures]].map((group) => broadcastName(group, EXPERIENCE_PREFIX))));
  for (const body of created) {
    assert.equal(body.segment_id, 'segment-1');
    assert.equal(body.from, 'updates@example.com');
    assert.match(body.name, /^Experience update [0-9a-f]{12}$/);
    assert.equal(body.subject.startsWith('Experience update'), true);
    assert.match(body.html, /href="\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}"/);
    assert.match(body.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
    assert.match(body.html, /A &lt;b&gt;note&lt;\/b&gt;/);
    assert.match(body.html, /PO Box 1/);
    assert.match(body.html, /Résumé \(PDF\)/);
    assert.ok(!JSON.stringify(body).includes('test-send-token'));
  }
});

test('two events of one role share its broadcast', async (t) => {
  const calls = mockResend(t);
  const again = { ...added, id: 'experience:dddddddddddd:role-baker-hill-intern:role-updated', kind: 'role-updated' };
  const response = await (await worker.fetch(request({ events: [added, again] }), environment())).json();
  assert.deepEqual(response.sent, [added.id, again.id]);
  const created = calls.filter((call) => call.route === 'POST /broadcasts');
  assert.equal(created.length, 1);
  assert.equal(created[0].body.topic_id, 'topic-baker');
  assert.equal(created[0].body.subject, 'Experience updates: 2 changes');
});

test('a role without a topic is skipped and reported, never sent to the segment', async (t) => {
  const calls = mockResend(t);
  const tutor = { ...added, id: 'experience:eeeeeeeeeeee:role-iu-homework-central-tutor:role-added', roleId: 'role-iu-homework-central-tutor' };
  const response = await (await worker.fetch(request({ events: [tutor, added] }), environment())).json();
  assert.deepEqual(response, { message: 'Sent.', sent: [added.id], skipped: [tutor.id], broadcasts: ['broadcast-new'] });
  for (const call of calls.filter((item) => item.route === 'POST /broadcasts')) assert.ok(call.body.topic_id);
  t.mock.restoreAll();
  const alone = mockResend(t);
  assert.deepEqual(await (await worker.fetch(request({ events: [tutor] }), environment())).json(), { message: 'No role with a topic; nothing sent.', sent: [], skipped: [tutor.id], broadcasts: [] });
  assert.ok(!routes(alone).includes('POST /broadcasts'));
});

test('role events can go out alone, but figures need the experience topic: 503 before anything is read', async (t) => {
  const calls = mockResend(t);
  const roleOnly = environment({ NEWSLETTER_TOPICS: { 'role-baker-hill-intern': 'topic-baker' } });
  assert.equal(await status({ events: [added] }, roleOnly), 200);
  assert.equal(calls.find((call) => call.route === 'POST /broadcasts').body.topic_id, 'topic-baker');
  const before = calls.length;
  const response = await worker.fetch(request({ events: [added, figures] }), roleOnly);
  assert.equal(response.status, 503);
  assert.equal(calls.length, before);
});

test('a project broadcast name never counts as an experience one, and the reverse', async (t) => {
  const project = await broadcastName([{ id: added.id }]);
  assert.ok(project.startsWith('Project update '));
  const calls = mockResend(t, { broadcasts: [{ id: 'p', name: project, status: 'sent' }] });
  assert.equal((await (await worker.fetch(request({ events: [added] }), environment())).json()).sent.length, 1);
  assert.ok(routes(calls).includes('POST /broadcasts'));
});

test('events an earlier experience broadcast announced are skipped; the rest go out together', async (t) => {
  const name = await broadcastName([added], EXPERIENCE_PREFIX);
  let calls = mockResend(t, { broadcasts: [{ id: 'old', name, status: 'sent' }, { id: 'other', name: 'Spring sale', status: 'sent' }] });
  const env = environment();
  assert.deepEqual(await (await worker.fetch(request({ events: [added] }), env)).json(), { message: 'Nothing new.', sent: [], skipped: [], broadcasts: [] });
  assert.deepEqual(routes(calls), ['GET /broadcasts']);
  const mixed = await (await worker.fetch(request({ events: [added, updated, figures] }), env)).json();
  assert.deepEqual(mixed.sent, [updated.id, figures.id]);
  const created = calls.filter((call) => call.route === 'POST /broadcasts').map((call) => call.body);
  assert.deepEqual(created.map((body) => body.name), await Promise.all([[updated], [figures]].map((group) => broadcastName(group, EXPERIENCE_PREFIX))));
  t.mock.restoreAll();
  calls = mockResend(t, { broadcasts: [{ id: 'old', name, status: 'sent' }] });
  assert.equal(await status({ events: [added] }), 200);
  assert.ok(!routes(calls).includes('POST /broadcasts'));
});

test('a draft left by a stopped run is sent instead of a second copy', async (t) => {
  const name = await broadcastName([added], EXPERIENCE_PREFIX);
  const detail = { object: 'broadcast', id: 'draft-1', segment_id: 'segment-1', topic_id: 'topic-baker', status: 'draft' };
  let calls = mockResend(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': detail } });
  const response = await (await worker.fetch(request({ events: [updated, added] }), environment())).json();
  assert.deepEqual(response.broadcasts, ['broadcast-new', 'draft-1']);
  assert.deepEqual(routes(calls), ['GET /broadcasts', 'POST /broadcasts', 'POST /broadcasts/broadcast-new/send', 'GET /broadcasts/draft-1', 'POST /broadcasts/draft-1/send']);
  // A draft made for another topic is deleted and a new broadcast is sent in its place.
  t.mock.restoreAll();
  calls = mockResend(t, { broadcasts: [{ id: 'draft-1', name, status: 'draft' }], resend: { 'GET /broadcasts/draft-1': { ...detail, topic_id: 'topic-old' } } });
  const stale = await (await worker.fetch(request({ events: [updated, added] }), environment())).json();
  assert.deepEqual(stale.broadcasts, ['broadcast-new', 'broadcast-new']);
  assert.ok(routes(calls).includes('DELETE /broadcasts/draft-1'));
});

test('without an experience topic nothing is read or sent: 503', async (t) => {
  const calls = mockResend(t);
  const topics = { flinstone: 'topic-flinstone', qpu: 'topic-qpu' };
  for (const NEWSLETTER_TOPICS of [topics, JSON.stringify(topics), undefined, '', 'not json', { ...topics, experience: '' }, { ...topics, experience: 'bad id!' }, { ...topics, experience: 5 }]) {
    const response = await worker.fetch(request({ events: [added] }), environment({ NEWSLETTER_TOPICS }));
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { message: 'Experience updates are not available yet.' });
  }
  assert.equal(calls.length, 0, 'no broadcast, and never one without a topic_id');
});

test('every experience broadcast carries a topic_id, also when NEWSLETTER_TOPICS is JSON text', async (t) => {
  const calls = mockResend(t);
  const env = environment({ NEWSLETTER_TOPICS: JSON.stringify({ experience: 'topic-from-text' }) });
  assert.equal(experienceTopic(env), 'topic-from-text');
  assert.equal(await status({ events: [added] }, env), 200);
  for (const call of calls.filter((item) => item.route === 'POST /broadcasts')) assert.equal(call.body.topic_id, 'topic-from-text');
});

test('the project send route is unaffected by the experience topic', async (t) => {
  const calls = mockResend(t);
  const projectEvent = { id: 'promotion:x#1', project: 'flinstone', title: 'Promote', href: 'https://github.com/BPForbes/x' };
  const response = await worker.fetch(new Request(`${base}/api/newsletter/send`, { method: 'POST', headers: { Authorization: 'Bearer test-send-token' }, body: JSON.stringify({ events: [projectEvent] }) }), environment());
  assert.equal(response.status, 200);
  assert.equal(calls.find((call) => call.route === 'POST /broadcasts').body.topic_id, 'topic-flinstone');
});

test('Resend failures send nothing more and say so', async (t) => {
  let calls = mockResend(t, { resend: { 'GET /broadcasts': 500 } });
  assert.equal(await status({ events: [added] }), 502);
  assert.deepEqual(routes(calls), ['GET /broadcasts']);
  t.mock.restoreAll();
  calls = mockResend(t, { resend: { 'POST /broadcasts': 422 } });
  assert.equal(await status({ events: [added] }), 502);
  assert.ok(!routes(calls).some((route) => route.endsWith('/send')));
  t.mock.restoreAll();
  calls = mockResend(t, { resend: { 'POST /broadcasts/broadcast-new/send': 500 } });
  const response = await worker.fetch(request({ events: [added] }), environment());
  assert.equal(response.status, 502);
  assert.match((await response.json()).message, /next run sends the draft/);
});

test('the body cap answers 413 before anything is read from Resend', async (t) => {
  const calls = mockResend(t);
  assert.equal(await status({ events: [{ ...added, bullets: Array(12).fill('x'.repeat(500)) }], note: 'y'.repeat(70000) }), 413);
  assert.equal(calls.length, 0);
});
