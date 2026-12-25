/** What a reader can choose to receive: project releases, experience updates, or both. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import worker, { experienceTopic, kindsOf, signToken, topicMap, verifyToken } from '../index.mjs';
import { ROLE_LABELS, TOPIC_LABELS } from '../topics.mjs';

const projectTopics = { flinstone: 'topic-flinstone', keyquorum: 'topic-keyquorum', qpu: 'topic-qpu', 'homework-central': 'topic-hc' };
const environmentWith = (topics) => ({
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_TOPICS: topics,
});
const environment = () => environmentWith(projectTopics);
const environmentWithExperience = () => environmentWith({ ...projectTopics, experience: 'topic-experience' });

const base = 'https://newsletter.example';
const NO_KIND = 'Choose at least one kind of update.';
const soon = () => Math.floor(Date.now() / 1000) + 600;

function mockProviders(t, resend = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(String(url));
    const route = `${options?.method ?? 'GET'} ${target.pathname}`;
    calls.push({ url: String(url), route, options, body: options?.body ? JSON.parse(options.body) : undefined });
    if (target.hostname.includes('cloudflare')) return Response.json({ success: true, hostname: 'bailey-forbes.com', action: 'contact' });
    if (route in resend) return typeof resend[route] === 'number' ? Response.json({ message: 'mock' }, { status: resend[route] }) : Response.json(resend[route]);
    if (route.startsWith('GET /contacts/')) return Response.json({ message: 'not found' }, { status: 404 });
    return Response.json({ id: 'ok' });
  });
  return calls;
}
const resendCalls = (calls) => calls.filter((call) => call.url.startsWith('https://api.resend.com'));
const post = (path, body) => new Request(`${base}${path}`, { method: 'POST', headers: { Origin: 'https://bailey-forbes.com', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const subscribe = (extra) => post('/api/newsletter/subscribe', { email: 'reader@example.com', token: 'turnstile', ...extra });
const preferences = (body) => post('/api/newsletter/preferences', body);
const manageToken = (env) => signToken(env, { p: 'm', e: 'reader@example.com', x: soon() });
const confirmForm = (token) =>
  new Request(`${base}/newsletter/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `t=${encodeURIComponent(token)}` });
const confirmToken = (env, claims) => signToken(env, { p: 'c', e: 'reader@example.com', x: soon(), ...claims });
const subscriptions = (topics) => topics.map((topic) => topic.subscription);

test('the experience topic is read from NEWSLETTER_TOPICS and is never a project', () => {
  assert.equal(experienceTopic(environmentWithExperience()), 'topic-experience');
  assert.equal(experienceTopic(environment()), undefined);
  assert.equal(experienceTopic(environmentWith(JSON.stringify({ experience: 'topic-json' }))), 'topic-json');
  assert.equal(experienceTopic(environmentWith({ experience: 'not a valid id!' })), undefined);
  assert.equal(experienceTopic(environmentWith(['experience'])), undefined);
  assert.deepEqual([...topicMap(environmentWithExperience()).keys()], ['flinstone', 'keyquorum', 'qpu', 'homework-central']);
});

test('kinds must be a non-empty list of known kinds without repeats', async (t) => {
  for (const kinds of [[], ['nope'], ['projects', 'projects'], 'projects', ['projects', 'experience', 'projects'], [1]]) {
    const calls = mockProviders(t);
    const response = await worker.fetch(subscribe({ kinds }), environmentWithExperience());
    assert.equal(response.status, 400, JSON.stringify(kinds));
    assert.equal((await response.json()).message, NO_KIND);
    assert.equal(calls.length, 0);
    t.mock.restoreAll();
  }
});

test('experience is refused, not dropped, while no experience topic is configured', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  for (const kinds of [['experience'], ['projects', 'experience']]) {
    const response = await worker.fetch(subscribe({ kinds }), env);
    assert.equal(response.status, 503);
    assert.equal((await response.json()).message, 'Experience updates are not available yet.');
  }
  const saved = await worker.fetch(preferences({ t: await manageToken(env), action: 'save', kinds: ['experience'] }), env);
  assert.equal(saved.status, 503);
  assert.equal(calls.length, 0);
});

test('a sign-up without kinds, or with projects, is projects only and its token has no k', async (t) => {
  for (const extra of [{}, { kinds: ['projects'] }]) {
    const calls = mockProviders(t);
    assert.equal((await worker.fetch(subscribe(extra), environmentWithExperience())).status, 200);
    const link = resendCalls(calls)[0].body.text.match(/confirm\?t=(\S+)/)[1];
    const payload = await (await import('../index.mjs')).verifyToken(environmentWithExperience(), link, 'c');
    assert.equal('k' in payload, false);
    assert.match(resendCalls(calls)[0].body.text, /releases of every one of Bailey Forbes's projects\./);
    t.mock.restoreAll();
  }
});

test('an experience sign-up says so in its email and signs k', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t);
  await worker.fetch(subscribe({ kinds: ['experience'], projects: ['qpu'] }), env);
  const email = resendCalls(calls)[0];
  assert.match(email.body.text, /about changes to Bailey's experience\./);
  const { verifyToken } = await import('../index.mjs');
  const payload = await verifyToken(env, email.body.text.match(/confirm\?t=(\S+)/)[1], 'c');
  assert.equal(payload.k, 'e');
  assert.equal('t' in payload, false, 'the projects list is ignored when projects was not chosen');

  const both = mockProviders(t);
  await worker.fetch(subscribe({ kinds: ['experience', 'projects'], projects: ['keyquorum', 'qpu'] }), env);
  const mixed = resendCalls(both)[0];
  assert.match(mixed.body.text, /releases of KeyQuorum and QPU, and changes to his experience\./);
  assert.equal((await verifyToken(env, mixed.body.text.match(/confirm\?t=(\S+)/)[1], 'c')).k, 'pe');
});

test('the choice of kinds is part of the confirmation email key', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t);
  for (const extra of [{}, { kinds: ['experience'] }, { kinds: ['projects', 'experience'] }]) await worker.fetch(subscribe(extra), env);
  const keys = resendCalls(calls).map((call) => call.options.headers['Idempotency-Key']);
  assert.equal(new Set(keys).size, 3);
});

test('old tokens without k are projects only; an unknown k is an invalid link', async (t) => {
  assert.deepEqual(kindsOf({}), { projects: true, experience: false });
  assert.deepEqual(kindsOf({ k: 'pe' }), { projects: true, experience: true });
  assert.equal(kindsOf({ k: 'x' }), null);
  assert.equal(kindsOf({ k: 1 }), null);
  assert.equal(kindsOf({ k: '__proto__' }), null);

  const env = environmentWithExperience();
  const calls = mockProviders(t);
  assert.equal((await worker.fetch(confirmForm(await confirmToken(env, { k: 'zz' })), env)).status, 400);
  assert.equal(calls.length, 0);
  assert.equal((await worker.fetch(confirmForm(await confirmToken(env, {})), env)).status, 200);
  const create = resendCalls(calls).find((call) => call.route === 'POST /contacts');
  assert.deepEqual(subscriptions(create.body.topics), ['opt_in', 'opt_in', 'opt_in', 'opt_in', 'opt_out']);
});

test('confirming writes the three cases: projects, experience alone, both', async (t) => {
  const env = environmentWithExperience();
  const cases = [
    [{ t: ['qpu'] }, ['opt_out', 'opt_out', 'opt_in', 'opt_out', 'opt_out'], /releases of QPU/],
    [{ k: 'e' }, ['opt_out', 'opt_out', 'opt_out', 'opt_out', 'opt_in'], /changes to Bailey's experience/],
    [{ k: 'pe', t: ['keyquorum'] }, ['opt_out', 'opt_in', 'opt_out', 'opt_out', 'opt_in'], /releases of KeyQuorum, and changes to his experience/],
    [{ k: 'pe' }, ['opt_in', 'opt_in', 'opt_in', 'opt_in', 'opt_in'], /every one of Bailey Forbes's projects, and changes to his experience/],
  ];
  for (const [claims, expected, words] of cases) {
    const calls = mockProviders(t);
    const response = await worker.fetch(confirmForm(await confirmToken(env, claims)), env);
    assert.equal(response.status, 200);
    const create = resendCalls(calls).find((call) => call.route === 'POST /contacts');
    assert.deepEqual(subscriptions(create.body.topics), expected);
    assert.equal(create.body.topics.at(-1).id, 'topic-experience');
    assert.match(resendCalls(calls).at(-1).body.text, words);
    t.mock.restoreAll();
  }
});

test('an existing contact gets its topics saved before it is made active, experience included', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t, { 'GET /contacts/reader%40example.com': { object: 'contact', unsubscribed: true } });
  await worker.fetch(confirmForm(await confirmToken(env, { k: 'e' })), env);
  const routes = resendCalls(calls).map((call) => call.route);
  assert.deepEqual(routes.slice(0, 3), ['GET /contacts/reader%40example.com', 'PATCH /contacts/reader%40example.com/topics', 'PATCH /contacts/reader%40example.com']);
  assert.deepEqual(subscriptions(resendCalls(calls)[1].body), ['opt_out', 'opt_out', 'opt_out', 'opt_out', 'opt_in']);
});

test('a confirmation asking for experience is refused when the topic is gone', async (t) => {
  const calls = mockProviders(t);
  const env = environment();
  assert.equal((await worker.fetch(confirmForm(await confirmToken(env, { k: 'e' })), env)).status, 503);
  assert.equal(calls.length, 0);
});

test('a projects-only choice writes an explicit experience opt_out when configured, nothing when not', async (t) => {
  const withTopic = mockProviders(t);
  await worker.fetch(confirmForm(await confirmToken(environmentWithExperience(), {})), environmentWithExperience());
  const topics = resendCalls(withTopic).find((call) => call.route === 'POST /contacts').body.topics;
  assert.deepEqual(topics.at(-1), { id: 'topic-experience', subscription: 'opt_out' });
  t.mock.restoreAll();

  const without = mockProviders(t);
  await worker.fetch(confirmForm(await confirmToken(environment(), {})), environment());
  const plainTopics = resendCalls(without).find((call) => call.route === 'POST /contacts').body.topics;
  assert.equal(plainTopics.length, 4);
  assert.ok(plainTopics.every((topic) => topic.id !== 'topic-experience'));
});

test('reading preferences: experience is on only when explicitly opted in', async (t) => {
  const env = environmentWithExperience();
  const read = async (topics) => {
    mockProviders(t, { 'GET /contacts/reader%40example.com': { id: 'c-1' }, 'GET /contacts/reader%40example.com/topics': { data: topics } });
    const body = await (await worker.fetch(preferences({ t: await manageToken(env), action: 'read' }), env)).json();
    t.mock.restoreAll();
    return body;
  };
  assert.equal((await read([])).experience, false, 'unset is off');
  assert.equal((await read([{ id: 'topic-experience', subscription: 'opt_out' }])).experience, false);
  assert.equal((await read([{ id: 'topic-experience', subscription: 'opt_in' }])).experience, true);
  const alone = await read([...Object.values(projectTopics).map((id) => ({ id, subscription: 'opt_out' })), { id: 'topic-experience', subscription: 'opt_in' }]);
  assert.deepEqual([alone.projects, alone.all, alone.experience], [[], false, true]);

  mockProviders(t, { 'GET /contacts/reader%40example.com': { id: 'c-1' }, 'GET /contacts/reader%40example.com/topics': { data: [{ id: 'topic-experience', subscription: 'opt_in' }] } });
  const unconfigured = await (await worker.fetch(preferences({ t: await manageToken(environment()), action: 'read' }), environment())).json();
  assert.equal(unconfigured.experience, false);
});

test('saving preferences: absent kinds leaves experience untouched; kinds set it explicitly', async (t) => {
  const env = environmentWithExperience();
  const token = await manageToken(env);
  const calls = mockProviders(t);
  const untouched = await (await worker.fetch(preferences({ t: token, action: 'save', projects: ['qpu'] }), env)).json();
  assert.equal(resendCalls(calls).at(-1).body.length, 4, 'no experience entry');
  assert.equal('experience' in untouched, false);

  const alone = await worker.fetch(preferences({ t: token, action: 'save', kinds: ['experience'] }), env);
  assert.match((await alone.json()).message, /Saved\. You will get emails about changes to Bailey's experience\./);
  assert.deepEqual(subscriptions(resendCalls(calls).at(-1).body), ['opt_out', 'opt_out', 'opt_out', 'opt_out', 'opt_in']);

  const projectsOnly = await (await worker.fetch(preferences({ t: token, action: 'save', kinds: ['projects'], projects: ['qpu'] }), env)).json();
  assert.equal(projectsOnly.experience, false);
  assert.deepEqual(subscriptions(resendCalls(calls).at(-1).body), ['opt_out', 'opt_out', 'opt_in', 'opt_out', 'opt_out']);

  const both = await worker.fetch(preferences({ t: token, action: 'save', kinds: ['projects', 'experience'] }), env);
  assert.match((await both.json()).message, /every one of Bailey Forbes's projects, and changes to his experience\./);
  assert.ok(resendCalls(calls).at(-1).body.every((topic) => topic.subscription === 'opt_in'));

  const empty = await worker.fetch(preferences({ t: token, action: 'save', kinds: [] }), env);
  assert.equal(empty.status, 400);
  assert.equal((await empty.json()).message, NO_KIND);
});

test('a signed token whose k or t was changed is refused', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t);
  const token = await confirmToken(env, {});
  const [payload, signature] = token.split('.');
  const forged = JSON.parse(Buffer.from(payload, 'base64url').toString());
  forged.k = 'pe';
  const tampered = `${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${signature}`;
  const response = await worker.fetch(confirmForm(tampered), env);
  assert.notEqual(response.status, 200);
  assert.equal(resendCalls(calls).length, 0);
});

test('the confirm page words each choice before the button is pressed', async (t) => {
  const env = environmentWithExperience();
  mockProviders(t);
  for (const [claims, words] of [[{ k: 'e' }, /changes to Bailey&#39;s experience/], [{ k: 'pe' }, /and changes to his experience/]]) {
    const page = await worker.fetch(new Request(`${base}/newsletter/confirm?t=${encodeURIComponent(await confirmToken(env, claims))}`), env);
    assert.equal(page.status, 200);
    assert.match(await page.text(), words);
  }
});

test('a projects-only confirmation for an existing contact writes an explicit experience opt_out', async (t) => {
  // Signing up again without choosing experience takes it back: the choice is exactly what was confirmed.
  const env = environmentWithExperience();
  const calls = mockProviders(t, { 'GET /contacts/reader%40example.com': { object: 'contact', unsubscribed: false } });
  await worker.fetch(confirmForm(await confirmToken(env, {})), env);
  const patch = resendCalls(calls).find((call) => call.route === 'PATCH /contacts/reader%40example.com/topics');
  assert.deepEqual(patch.body.at(-1), { id: 'topic-experience', subscription: 'opt_out' });
});

test('saving experience alone ignores a projects list in the request', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t);
  const response = await worker.fetch(preferences({ t: await manageToken(env), action: 'save', kinds: ['experience'], projects: ['qpu'] }), env);
  assert.equal(response.status, 200);
  const patch = resendCalls(calls).find((call) => call.route.endsWith('/topics') && call.route.startsWith('PATCH'));
  assert.deepEqual(subscriptions(patch.body), ['opt_out', 'opt_out', 'opt_out', 'opt_out', 'opt_in']);
});

const roleTopics = { 'role-baker-hill-intern': 'topic-baker', 'role-emr-client-project': 'topic-emr', 'role-iu-homework-central-tutor': 'topic-tutor' };
const environmentWithRoles = () => environmentWith({ ...projectTopics, experience: 'topic-experience', ...roleTopics });
const createdTopics = (calls) => resendCalls(calls).find((call) => call.route === 'POST /contacts').body.topics;
const bySubscription = (topics) => Object.fromEntries(topics.map((topic) => [topic.id, topic.subscription]));

test('a sign-up names roles and topics; unknown ones are refused', async (t) => {
  for (const extra of [{ roles: ['nope'] }, { roles: [] }, { roles: 'role-baker-hill-intern' }, { roles: ['__proto__'] }, { topics: ['nope'] }, { topics: 'c' }, { topics: ['c', 7] }]) {
    const calls = mockProviders(t);
    const response = await worker.fetch(subscribe({ kinds: ['experience'], ...extra }), environmentWithRoles());
    assert.equal(response.status, 400, JSON.stringify(extra));
    assert.equal(calls.length, 0);
    t.mock.restoreAll();
  }
});

test('the token signs r only for a subset and g only when topics were chosen', async (t) => {
  const env = environmentWithRoles();
  const { verifyToken } = await import('../index.mjs');
  const claims = async (extra) => {
    const calls = mockProviders(t);
    assert.equal((await worker.fetch(subscribe(extra), env)).status, 200);
    const payload = await verifyToken(env, resendCalls(calls)[0].body.text.match(/confirm\?t=(\S+)/)[1], 'c');
    t.mock.restoreAll();
    return payload;
  };
  const defaults = await claims({ kinds: ['experience'] });
  assert.equal('r' in defaults, false);
  assert.equal('g' in defaults, false);
  const narrowed = await claims({ kinds: ['experience'], roles: ['role-emr-client-project', 'role-baker-hill-intern', 'role-emr-client-project'], topics: ['react', 'c'] });
  assert.deepEqual(narrowed.r, ['role-baker-hill-intern', 'role-emr-client-project']);
  assert.deepEqual(narrowed.g, ['c', 'react']);
  assert.equal('r' in await claims({ kinds: ['projects'], roles: ['role-emr-client-project'] }), false, 'roles follow experience');
  assert.deepEqual((await claims({ topics: [] })).g, undefined);
});

test('roles and topics are part of the confirmation email key', async (t) => {
  const env = environmentWithRoles();
  const calls = mockProviders(t);
  for (const extra of [{ kinds: ['experience'] }, { kinds: ['experience'], roles: ['role-emr-client-project'] }, { kinds: ['experience'], topics: ['c'] }]) await worker.fetch(subscribe(extra), env);
  assert.equal(new Set(resendCalls(calls).map((call) => call.options.headers['Idempotency-Key'])).size, 3);
});

test('confirming writes an explicit setting for every project, experience and role topic', async (t) => {
  const env = environmentWithRoles();
  const cases = [
    [{ k: 'e' }, { 'topic-experience': 'opt_in', 'topic-baker': 'opt_in', 'topic-emr': 'opt_in', 'topic-tutor': 'opt_in' }],
    [{ k: 'e', r: ['role-emr-client-project'] }, { 'topic-experience': 'opt_in', 'topic-baker': 'opt_out', 'topic-emr': 'opt_in', 'topic-tutor': 'opt_out' }],
    [{ t: ['qpu'] }, { 'topic-experience': 'opt_out', 'topic-baker': 'opt_out', 'topic-emr': 'opt_out', 'topic-tutor': 'opt_out' }],
    [{ k: 'pe', t: ['qpu'], g: ['c'] }, { 'topic-experience': 'opt_in', 'topic-baker': 'opt_in', 'topic-emr': 'opt_in', 'topic-tutor': 'opt_in' }],
  ];
  for (const [claims, expected] of cases) {
    const calls = mockProviders(t);
    assert.equal((await worker.fetch(confirmForm(await confirmToken(env, claims)), env)).status, 200);
    const topics = createdTopics(calls);
    assert.equal(topics.length, 4 + 1 + 3);
    assert.ok(topics.every((topic) => topic.subscription === 'opt_in' || topic.subscription === 'opt_out'));
    const settings = bySubscription(topics);
    for (const [id, subscription] of Object.entries(expected)) assert.equal(settings[id], subscription, id);
    t.mock.restoreAll();
  }
});

test('an old token without r or g decodes to every role and no topic', async (t) => {
  const env = environmentWithRoles();
  const calls = mockProviders(t);
  assert.equal((await worker.fetch(confirmForm(await confirmToken(env, { k: 'e' })), env)).status, 200);
  assert.ok(createdTopics(calls).filter((topic) => Object.values(roleTopics).includes(topic.id)).every((topic) => topic.subscription === 'opt_in'));
});

test('a token with a malformed r or g is an invalid link', async (t) => {
  const env = environmentWithRoles();
  const calls = mockProviders(t);
  for (const claims of [{ k: 'e', r: ['nope'] }, { k: 'e', r: 'role-emr-client-project' }, { k: 'e', r: [] }, { g: ['nope'] }, { g: 'c' }, { g: [] }]) {
    assert.equal((await worker.fetch(confirmForm(await confirmToken(env, claims)), env)).status, 400, JSON.stringify(claims));
  }
  assert.equal(calls.length, 0);
});

test('a role that has no topic in NEWSLETTER_TOPICS is simply not written', async (t) => {
  const env = environmentWithExperience();
  const calls = mockProviders(t);
  await worker.fetch(confirmForm(await confirmToken(env, { k: 'e', r: ['role-emr-client-project'] })), env);
  assert.equal(createdTopics(calls).length, 5);
});

test('reading preferences: a role topic nobody set is off, one opted in is on; topics come from the token', async (t) => {
  const env = environmentWithRoles();
  const read = async (topics, token) => {
    mockProviders(t, { 'GET /contacts/reader%40example.com': { id: 'c-1' }, 'GET /contacts/reader%40example.com/topics': { data: topics } });
    const body = await (await worker.fetch(preferences({ t: token ?? await manageToken(env), action: 'read' }), env)).json();
    t.mock.restoreAll();
    return body;
  };
  const none = await read([]);
  assert.deepEqual([none.roles, none.topics], [[], []]);
  const some = await read([{ id: 'topic-emr', subscription: 'opt_in' }, { id: 'topic-baker', subscription: 'opt_out' }]);
  assert.deepEqual(some.roles, ['role-emr-client-project']);
  const withTopics = await read([], await signToken(env, { p: 'm', e: 'reader@example.com', x: soon(), g: ['c', 'react'] }));
  assert.deepEqual(withTopics.topics, ['c', 'react']);
  const forged = await read([], await signToken(env, { p: 'm', e: 'reader@example.com', x: soon(), g: ['nope'] }));
  assert.deepEqual(forged.topics, []);
});

test('saving preferences writes roles with experience and leaves them alone without it', async (t) => {
  const env = environmentWithRoles();
  const token = await manageToken(env);
  const calls = mockProviders(t);
  const patched = () => resendCalls(calls).at(-1).body;
  const untouched = await (await worker.fetch(preferences({ t: token, action: 'save', projects: ['qpu'], roles: ['role-emr-client-project'] }), env)).json();
  assert.equal(patched().length, 4);
  assert.equal('roles' in untouched, false);

  const subset = await (await worker.fetch(preferences({ t: token, action: 'save', kinds: ['experience'], roles: ['role-emr-client-project'], topics: ['c'] }), env)).json();
  assert.deepEqual(subset.roles, ['role-emr-client-project']);
  assert.deepEqual(subset.topics, ['c']);
  assert.deepEqual(bySubscription(patched()), { ...Object.fromEntries(Object.values(projectTopics).map((id) => [id, 'opt_out'])), 'topic-experience': 'opt_in', 'topic-baker': 'opt_out', 'topic-emr': 'opt_in', 'topic-tutor': 'opt_out' });

  const all = await (await worker.fetch(preferences({ t: token, action: 'save', kinds: ['experience'] }), env)).json();
  assert.deepEqual(all.roles, Object.keys(roleTopics));
  assert.ok(patched().filter((topic) => topic.id in Object.fromEntries(Object.values(roleTopics).map((id) => [id, 1]))).every((topic) => topic.subscription === 'opt_in'));

  const off = await (await worker.fetch(preferences({ t: token, action: 'save', kinds: ['projects'] }), env)).json();
  assert.deepEqual(off.roles, []);
  assert.ok(patched().filter((topic) => topic.id.startsWith('topic-') && Object.values(roleTopics).includes(topic.id)).every((topic) => topic.subscription === 'opt_out'));

  const refused = await worker.fetch(preferences({ t: token, action: 'save', kinds: ['experience'], roles: ['nope'] }), env);
  assert.equal(refused.status, 400);
});

test('the welcome email carries the chosen topics in the manage link', async (t) => {
  const env = environmentWithRoles();
  const calls = mockProviders(t);
  await worker.fetch(confirmForm(await confirmToken(env, { g: ['c', 'react'] })), env);
  const welcome = resendCalls(calls).at(-1).body.text;
  const token = decodeURIComponent(welcome.match(/newsletter-manage=([\w.-]+)/)[1]);
  const { verifyToken } = await import('../index.mjs');
  assert.deepEqual((await verifyToken(env, token, 'm')).g, ['c', 'react']);
});

const everyChoice = () => ({
  kinds: ['projects', 'experience'],
  projects: Object.keys(projectTopics),
  roles: Object.keys(roleTopics).concat('role-homework-central-migration'),
  topics: Object.keys(TOPIC_LABELS),
});

test('a sign-up with every project, role and topic is accepted, signed and confirmed', async (t) => {
  const env = environmentWith({ ...projectTopics, experience: 'topic-experience', ...roleTopics, 'role-homework-central-migration': 'topic-migration' });
  const calls = mockProviders(t);
  const email = `${'a'.repeat(242)}@example.com`;
  assert.equal(email.length, 254);
  const response = await worker.fetch(post('/api/newsletter/subscribe', { email, token: 'turnstile', ...everyChoice() }), env);
  assert.equal(response.status, 200);
  const link = resendCalls(calls)[0].body.text.match(/confirm\?t=(\S+)/)[1];
  assert.ok(link.length <= 2048, `token is ${link.length} chars`);
  const payload = await verifyToken(env, link, 'c');
  assert.deepEqual(payload.r, Object.keys(ROLE_LABELS));
  assert.deepEqual(payload.g, Object.keys(TOPIC_LABELS));
  t.mock.restoreAll();
  const confirmCalls = mockProviders(t);
  assert.equal((await worker.fetch(confirmForm(link), env)).status, 200);
  assert.ok(createdTopics(confirmCalls).length >= 5 + 4);
});

test('saving preferences accepts every topic and role', async (t) => {
  const env = environmentWithRoles();
  mockProviders(t);
  const { roles, topics } = everyChoice();
  const response = await worker.fetch(preferences({ t: await manageToken(env), action: 'save', kinds: ['experience'], roles, topics }), env);
  assert.equal(response.status, 200);
});

test('an empty roles list is refused even when experience is off', async (t) => {
  const calls = mockProviders(t);
  const response = await worker.fetch(subscribe({ kinds: ['projects'], roles: [] }), environmentWithRoles());
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test('confirmation keys differ per choice, and a choice without roles or topics keeps its old key', async (t) => {
  const env = environmentWithRoles();
  const calls = mockProviders(t);
  const choices = [{ kinds: ['experience'] }, { kinds: ['experience'], roles: ['role-emr-client-project'] }, { kinds: ['experience'], roles: ['role-baker-hill-intern'] }, { kinds: ['experience'], topics: ['c'] }, { kinds: ['experience'], topics: ['rust'] }, { kinds: ['projects'] }];
  for (const extra of choices) await worker.fetch(subscribe(extra), env);
  const keys = resendCalls(calls).map((call) => call.options.headers['Idempotency-Key'].split('/')[2]);
  assert.equal(new Set(keys).size, choices.length);
  assert.deepEqual(keys.map((key) => key.length), [8, 16, 16, 16, 16, 8]);
  const projectsOnly = createHash('sha256').update('*').digest('hex').slice(0, 8);
  assert.equal(keys[5], projectsOnly);
});

const withDevops = () => environmentWith({ ...projectTopics, 'devops-team': 'topic-devops' });

test('a project added later: a sign-up for every project includes it, and it can be chosen alone', async (t) => {
  const env = withDevops();
  const cases = [
    [{}, ['opt_in', 'opt_in', 'opt_in', 'opt_in', 'opt_in']],
    [{ t: ['devops-team'] }, ['opt_out', 'opt_out', 'opt_out', 'opt_out', 'opt_in']],
    [{ t: ['qpu'] }, ['opt_out', 'opt_out', 'opt_in', 'opt_out', 'opt_out']],
  ];
  for (const [claims, expected] of cases) {
    const calls = mockProviders(t);
    assert.equal((await worker.fetch(confirmForm(await confirmToken(env, claims)), env)).status, 200);
    const { topics } = resendCalls(calls).find((call) => call.route === 'POST /contacts').body;
    assert.deepEqual(subscriptions(topics), expected);
    assert.equal(topics.at(-1).id, 'topic-devops');
    t.mock.restoreAll();
  }
});

test('a project added later reads as off for a reader who never chose it', async (t) => {
  const env = withDevops();
  const read = async (topics) => {
    mockProviders(t, { 'GET /contacts/reader%40example.com': { id: 'c-1' }, 'GET /contacts/reader%40example.com/topics': { data: topics } });
    const body = await (await worker.fetch(preferences({ t: await manageToken(env), action: 'read' }), env)).json();
    t.mock.restoreAll();
    return [body.projects, body.all];
  };
  const older = Object.keys(projectTopics);
  assert.deepEqual(await read([]), [older, false]);
  assert.deepEqual(await read([{ id: 'topic-devops', subscription: 'opt_out' }]), [older, false]);
  assert.deepEqual(await read([{ id: 'topic-devops', subscription: 'opt_in' }]), [[...older, 'devops-team'], true]);
});
