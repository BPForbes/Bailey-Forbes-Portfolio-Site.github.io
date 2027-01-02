/** The "Your choice" block: its rows, its HTML and text, and where the Worker shows it. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker, { signToken } from '../index.mjs';
import { CHOICE_RAW_HTML, TEMPLATES, choiceHtml, choiceLists, choiceRows, choiceText, choiceVariables, render } from '../templates.mjs';
import { ROLE_LABELS, TOPIC_LABELS } from '../topics.mjs';
import { LIGHT } from '../email/tokens.mjs';
import { plain } from './email-test-helpers.mjs';

const both = { projects: true, experience: true };
const rowsOf = (choice) => Object.fromEntries(choiceRows(choice));

test('choiceRows gives Topics, Experience and Projects in that order', () => {
  assert.deepEqual(choiceRows({ kinds: both }).map(([label]) => label), ['Topics', 'Experience', 'Projects']);
});

test('All and None follow every combination of kinds', () => {
  for (const projectsOn of [true, false]) {
    for (const experienceOn of [true, false]) {
      const kinds = { projects: projectsOn, experience: experienceOn };
      const rows = rowsOf({ kinds });
      assert.equal(rows.Projects, projectsOn ? 'All' : 'None', JSON.stringify(kinds));
      assert.equal(rows.Experience, experienceOn ? 'All' : 'None', JSON.stringify(kinds));
      assert.equal(rows.Topics, 'None', 'topics never narrow by themselves');
      const narrowed = rowsOf({ kinds, projects: projectsOn ? ['qpu'] : [], roles: ['role-baker-hill-intern'], topics: ['c'] });
      assert.equal(narrowed.Projects, projectsOn ? 'QPU' : 'None');
      assert.equal(narrowed.Experience, experienceOn ? 'Software engineer intern' : 'None');
      assert.equal(narrowed.Topics, 'C');
    }
  }
});

test('kinds may be a list of names, and absent kinds follow the lists', () => {
  assert.deepEqual(rowsOf({ kinds: ['experience'] }), { Topics: 'None', Experience: 'All', Projects: 'None' });
  assert.deepEqual(rowsOf({}), { Topics: 'None', Experience: 'None', Projects: 'All' });
  assert.deepEqual(rowsOf({ projects: [] }), { Topics: 'None', Experience: 'None', Projects: 'None' });
});

test('labels come from the maps, in the order given, joined with a middle dot', () => {
  const rows = rowsOf({ kinds: both, projects: ['keyquorum', 'qpu'], roles: ['role-emr-client-project', 'role-iu-homework-central-tutor'], topics: ['c', 'react', 'ci-cd'] });
  assert.equal(rows.Topics, 'C · React · CI/CD');
  assert.equal(rows.Experience, `${ROLE_LABELS['role-emr-client-project']} · ${ROLE_LABELS['role-iu-homework-central-tutor']}`);
  assert.equal(rows.Projects, 'KeyQuorum · QPU');
  assert.deepEqual(choiceLists({ kinds: both, topics: ['c', 'react'], projects: ['qpu'] }), { topics: ['C', 'React'], experience: 'All', projects: ['QPU'] });
});

test('ids the maps do not know never reach the output', () => {
  const rows = rowsOf({ kinds: both, projects: ['<script>', '__proto__', 'qpu'], roles: ['toString', 7], topics: ['<b>', 'constructor', 'rust'] });
  assert.deepEqual(rows, { Topics: 'Rust', Experience: 'All', Projects: 'QPU' });
  const html = choiceHtml(choiceRows({ kinds: both, topics: ['<b>'] }));
  assert.ok(!html.includes('<b>'));
});

test('the HTML escapes every label and value', () => {
  const html = choiceHtml([['A<b>', 'x < y & "z"'], ['Topics', TOPIC_LABELS.csharp]]);
  assert.ok(!html.includes('<b>') && !html.includes('x < y'));
  assert.ok(html.includes('A&lt;b&gt;') && html.includes('x &lt; y &amp; &quot;z&quot;') && html.includes('C#'));
});

test('the HTML uses the kit: inline styles, dark-mode classes, stacking cells and no new colours', () => {
  const html = choiceHtml(choiceRows({ kinds: both, topics: ['c'] }));
  assert.match(html, /class="stack tx-label"/);
  assert.match(html, /class="stack tx"/);
  assert.match(html, /class="bd-hair"/);
  for (const colour of html.match(/#[0-9a-f]{6}/gi)) assert.ok([LIGHT.label, LIGHT.text, LIGHT.hairline].includes(colour.toLowerCase()), colour);
  assert.ok(!html.includes('<h1') && !html.includes('<h2'));
});

test('the plain text mirrors the HTML row for row', () => {
  const rows = choiceRows({ kinds: both, projects: ['flinstone', 'emr'], roles: ['role-baker-hill-intern'], topics: ['c', 'react'] });
  const html = choiceHtml(rows);
  const cells = [...html.matchAll(/<td class="stack[^"]*"[^>]*>([^<]*)<\/td>/g)].map((match) => plain(match[1]));
  const fromHtml = [];
  for (let index = 0; index < cells.length; index += 2) fromHtml.push(`${cells[index].toUpperCase()}: ${cells[index + 1]}`);
  const lines = choiceText(rows).split('\n');
  assert.equal(lines[0], 'Your choice');
  assert.ok(plain(html).includes('Your choice'));
  assert.deepEqual(lines.slice(1), fromHtml);
  assert.deepEqual(lines.slice(1), ['TOPICS: C · React', 'EXPERIENCE: Software engineer intern', 'PROJECTS: Flinstone Kernel · Electronic medical record']);
});

test('confirm and welcome show the block where it is passed, and read as before without it', () => {
  const variables = choiceVariables({ kinds: both, topics: ['rust'], projects: ['qpu'] });
  for (const [name, required] of [['confirm', { CONFIRM_URL: 'https://x.test/c' }], ['welcome', { PREFERENCES_URL: 'https://x.test/p' }]]) {
    const filled = render(TEMPLATES[name], { ...required, ...variables }, { rawHtml: CHOICE_RAW_HTML });
    assert.ok(plain(filled.html).includes('Your choice'), name);
    assert.match(filled.html, />Rust<\/td>/);
    assert.ok(filled.text.includes('Your choice\nTOPICS: Rust\nEXPERIENCE: All\nPROJECTS: QPU\n\n'), name);
    const bare = render(TEMPLATES[name], required);
    assert.ok(!bare.html.includes('Your choice') && !bare.text.includes('Your choice'), name);
    assert.ok(!/\n\n\n/.test(bare.text), `${name}: no extra gap without the block`);
  }
});

// The Worker end to end.
const projectTopics = { flinstone: 'topic-flinstone', keyquorum: 'topic-keyquorum', qpu: 'topic-qpu', 'homework-central': 'topic-hc' };
const roleTopics = { 'role-baker-hill-intern': 'topic-baker', 'role-emr-client-project': 'topic-emr', 'role-iu-homework-central-tutor': 'topic-tutor' };
const environment = (extra = {}) => ({
  NEWSLETTER_RATE_LIMITER: { limit: async () => ({ success: true }) },
  TURNSTILE_SECRET: 'test-only',
  RESEND_API_KEY: 'test-only',
  NEWSLETTER_FROM: 'updates@example.com',
  NEWSLETTER_SEGMENT_ID: 'segment-1',
  NEWSLETTER_CONFIRM_KEY: 'test-confirm-key-for-unit-tests-only',
  NEWSLETTER_SEND_TOKEN: 'test-send-token',
  NEWSLETTER_TOPICS: { ...projectTopics, experience: 'topic-experience', ...roleTopics },
  ...extra,
});
const base = 'https://newsletter.example';
const soon = () => Math.floor(Date.now() / 1000) + 600;

function mockProviders(t, resend = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const target = new URL(String(url));
    const route = `${options?.method ?? 'GET'} ${target.pathname}`;
    calls.push({ route, body: options?.body ? JSON.parse(options.body) : undefined });
    if (target.hostname.includes('cloudflare')) return Response.json({ success: true, hostname: 'bailey-forbes.com', action: 'contact' });
    if (route in resend) return Response.json(resend[route]);
    if (route.startsWith('GET /contacts/')) return Response.json({ message: 'not found' }, { status: 404 });
    return Response.json({ id: 'ok' });
  });
  return calls;
}
const sentEmails = (calls) => calls.filter((call) => call.route === 'POST /emails').map((call) => call.body);
const post = (path, body, headers = { Origin: 'https://bailey-forbes.com' }) => new Request(`${base}${path}`, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const confirmForm = (token) => new Request(`${base}/newsletter/confirm`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `t=${encodeURIComponent(token)}` });

test('the confirm and welcome emails the Worker sends carry the block', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  const signup = { email: 'reader@example.com', token: 'turnstile', kinds: ['projects', 'experience'], projects: ['qpu'], roles: ['role-emr-client-project'], topics: ['react', 'c'] };
  assert.equal((await worker.fetch(post('/api/newsletter/subscribe', signup), env)).status, 200);
  const [confirm] = sentEmails(calls);
  const expected = 'Your choice\nTOPICS: C · React\nEXPERIENCE: Software engineer, client-sponsored project\nPROJECTS: QPU\n\nConfirm subscription:';
  assert.ok(confirm.text.includes(expected), confirm.text);
  assert.match(confirm.html, /class="stack tx"[^>]*>C · React<\/td>/);
  const link = new URL(confirm.text.match(/https:\S+\/newsletter\/confirm\?t=\S+/)[0]);
  await worker.fetch(confirmForm(link.searchParams.get('t')), env);
  const welcome = sentEmails(calls).at(-1);
  assert.ok(welcome.text.includes(expected.replace('Confirm subscription:', 'Change what you get:')), welcome.text);
  assert.match(welcome.html, /class="stack tx"[^>]*>QPU<\/td>/);
});

test('with Resend templates on, CHOICE_HTML and CHOICE_TEXT go as variables', async (t) => {
  const env = environment({ NEWSLETTER_RESEND_TEMPLATES: 'on' });
  const calls = mockProviders(t);
  await worker.fetch(post('/api/newsletter/subscribe', { email: 'reader@example.com', token: 'turnstile' }), env);
  const { variables } = sentEmails(calls)[0].template;
  assert.equal(variables.CHOICE_TEXT, 'Your choice\nTOPICS: None\nEXPERIENCE: None\nPROJECTS: All\n\n');
  assert.match(variables.CHOICE_HTML, /^<div /);
});

test('an old confirmation token without g or r claims still confirms: Topics None, Experience All', async (t) => {
  const env = environment();
  const calls = mockProviders(t);
  const token = await signToken(env, { p: 'c', e: 'reader@example.com', x: soon(), k: 'pe' });
  assert.equal((await worker.fetch(confirmForm(token), env)).status, 200);
  const welcome = sentEmails(calls).at(-1);
  assert.ok(welcome.text.includes('TOPICS: None\nEXPERIENCE: All\nPROJECTS: All'), welcome.text);
  const projectsOnly = await signToken(env, { p: 'c', e: 'reader@example.com', x: soon() });
  assert.equal((await worker.fetch(confirmForm(projectsOnly), env)).status, 200);
  assert.ok(sentEmails(calls).at(-1).text.includes('TOPICS: None\nEXPERIENCE: None\nPROJECTS: All'));
});

test('the preferences read and save answers include the choice, and keep their fields', async (t) => {
  const env = environment();
  const token = await signToken(env, { p: 'm', e: 'reader@example.com', x: soon(), g: ['rust', 'c'] });
  mockProviders(t, {
    'GET /contacts/reader%40example.com': { id: 'c-1' },
    'GET /contacts/reader%40example.com/topics': { data: [{ id: 'topic-flinstone', subscription: 'opt_out' }, { id: 'topic-experience', subscription: 'opt_in' }, { id: 'topic-emr', subscription: 'opt_in' }] },
  });
  const read = await (await worker.fetch(post('/api/newsletter/preferences', { t: token, action: 'read' }), env)).json();
  assert.deepEqual(Object.keys(read).slice(0, 8), ['message', 'email', 'projects', 'all', 'experience', 'roles', 'topics', 'choice']);
  assert.deepEqual(read.choice, {
    topics: ['C', 'Rust'],
    experience: ['Software engineer, client-sponsored project'],
    projects: ['KeyQuorum', 'QPU', 'Homework Central'],
    rows: [['Topics', 'C · Rust'], ['Experience', 'Software engineer, client-sponsored project'], ['Projects', 'KeyQuorum · QPU · Homework Central']],
  });

  const saved = await (await worker.fetch(post('/api/newsletter/preferences', { t: token, action: 'save', kinds: ['experience'], topics: ['quantum'] }), env)).json();
  assert.deepEqual(saved.choice, { topics: ['Quantum computing'], experience: 'All', projects: 'None', rows: [['Topics', 'Quantum computing'], ['Experience', 'All'], ['Projects', 'None']] });
  assert.equal(saved.experience, true);
  // A save answers with a fresh manage token that carries the saved topics, so a later
  // read with it restores them instead of the ones the old link was signed with.
  assert.equal(typeof saved.manage, 'string');
  assert.notEqual(saved.manage, token);
  const reread = await (await worker.fetch(post('/api/newsletter/preferences', { t: saved.manage, action: 'read' }), env)).json();
  assert.deepEqual(reread.topics, ['quantum']);
  const payload = JSON.parse(Buffer.from(saved.manage.split('.')[0], 'base64url').toString());
  assert.equal(payload.p, 'm');
  assert.equal(payload.e, 'reader@example.com');

  const kept = await (await worker.fetch(post('/api/newsletter/preferences', { t: token, action: 'save', projects: ['qpu'] }), env)).json();
  assert.deepEqual(kept.choice, { topics: [], projects: ['QPU'], rows: [['Topics', 'None'], ['Projects', 'QPU']] }, 'experience left alone is not reported');
});

test('a preferences read with every topic on says All', async (t) => {
  const env = environment();
  mockProviders(t, {
    'GET /contacts/reader%40example.com': { id: 'c-1' },
    'GET /contacts/reader%40example.com/topics': { data: [{ id: 'topic-experience', subscription: 'opt_in' }, ...Object.values(roleTopics).map((id) => ({ id, subscription: 'opt_in' }))] },
  });
  const read = await (await worker.fetch(post('/api/newsletter/preferences', { t: await signToken(env, { p: 'm', e: 'reader@example.com', x: soon() }), action: 'read' }), env)).json();
  assert.deepEqual(read.choice.rows, [['Topics', 'None'], ['Experience', 'All'], ['Projects', 'All']]);
});

test('the direct route never takes the choice block from a caller', async (t) => {
  const calls = mockProviders(t);
  for (const key of ['CHOICE_HTML', 'CHOICE_TEXT']) {
    const response = await worker.fetch(post('/api/newsletter/email', { to: 'reader@example.com', template: 'welcome', variables: { PREFERENCES_URL: 'https://x.test/p', [key]: '<img src=x>' } }, { Authorization: 'Bearer test-send-token' }), environment());
    assert.equal(response.status, 400, key);
  }
  assert.equal(sentEmails(calls).length, 0);
});
