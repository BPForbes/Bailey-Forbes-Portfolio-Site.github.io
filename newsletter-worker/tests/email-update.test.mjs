import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateBody } from '../index.mjs';
import { MARK_URL, MARK_URL_LIGHT } from '../email/tokens.mjs';
import { TEMPLATES, projectSection, render, requiredKeys } from '../templates.mjs';

const article = 'https://bailey-forbes.com/projects/flinstone/releases/5.3.0/';
const picture = { src: `${article}after.gif`, still: `${article}after.png`, alt: 'The Flinstone Kernel lab terminal.', width: 1200, height: 800 };
const one = { id: 'a', kind: 'promotion', project: 'flinstone', title: 'Promote develop to main', href: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/371', version: '5.3.0', summary: 'The kernel boots faster.', source: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone' };
const two = { id: 'b', kind: 'marked', project: 'flinstone', title: 'Fix the timer', href: 'https://github.com/BPForbes/Bailey-Forbes-Flinstone/pull/372', version: '5.3.0' };
const other = { id: 'c', kind: 'marked', project: 'keyquorum', title: 'Faster sync', href: 'https://github.com/BPForbes/KeyQuorum/pull/9', version: '1.4.0', summary: 'Sync is quicker.' };
const date = new Date(Date.UTC(2026, 11, 7));
const count = (text, part) => text.split(part).length - 1;

test('a one-event update has a lead title, no index and no other project', () => {
  const body = updateBody([{ ...one, article, image: picture }], { date });
  assert.equal(body.subject, 'Flinstone Kernel: Promote develop to main');
  assert.equal(count(body.html, '<h2 '), 1);
  assert.ok(!body.html.includes('This issue') && !body.html.includes('KeyQuorum'));
  assert.match(body.html, /7 DEC 2026/);
  assert.match(body.html, /\{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.match(body.text, /^The kernel boots faster\.\n\nNew on bailey-forbes\.com:/);
  assert.match(body.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.match(body.html, /<img src="[^"]+after\.gif" alt="The Flinstone Kernel lab terminal\." width="528" height="352"/);
});

test('several events in one project list each change under the project name', () => {
  const body = updateBody([one, two], { date });
  assert.equal(body.subject, 'Flinstone Kernel: 2 updates');
  assert.equal(count(body.html, '<h2 '), 1);
  assert.equal(count(body.html, '<li '), 2);
  assert.ok(!body.html.includes('This issue'));
  assert.ok(!body.html.includes('Read what changed'), 'no article, no button');
});

test('several projects get an index, a lead and a compact story with no picture or button', () => {
  const body = updateBody([{ ...one, article, image: picture }, { ...other, article: 'https://bailey-forbes.com/projects/keyquorum/releases/1.4.0/', image: { ...picture, src: 'https://bailey-forbes.com/projects/keyquorum/releases/1.4.0/after.png', still: undefined } }], { date });
  assert.equal(body.subject, 'Project updates: Flinstone Kernel, KeyQuorum');
  assert.equal(count(body.html, '<h2 '), 2);
  assert.match(body.html, /This issue/);
  assert.match(body.html, />01<[\s\S]*>02</);
  assert.equal(count(body.html, '<img src="https://bailey-forbes.com/projects'), 2, 'the lead picture (still and gif) only');
  assert.equal(count(body.html, '>Read what changed</a>'), 1, 'one button, in the lead');
  assert.match(body.html, />Read what changed →<\/a>/);
  assert.match(body.text, /This issue:\n1\. Flinstone Kernel \(Released to main\)\n2\. KeyQuorum \(Update\)/);
});

test('the mark is the PNG at 40 by 40 with a name, and nothing is SVG or script', () => {
  const { html } = updateBody([one, other], { date });
  assert.ok(html.includes(`<img class="mark-light" src="${MARK_URL_LIGHT}" width="40" height="40" alt="BF"`));
  assert.ok(html.includes(`<img class="mark-dark" src="${MARK_URL}" width="40" height="40" alt="BF"`));
  assert.ok(!html.includes('<svg') && !html.includes('.svg') && !html.includes('<script'));
  for (const image of html.match(/<img [^>]*>/g)) assert.ok(/alt="[^"]+"/.test(image) && /width="\d+"/.test(image) && /height="\d+"/.test(image), image);
});

test('the address line appears only when it is set, and is escaped', () => {
  assert.ok(!updateBody([one], { date }).html.includes('P.O. Box'));
  assert.ok(!updateBody([one], { date }).text.includes('P.O. Box'));
  const body = updateBody([one], { date, address: 'P.O. Box 1 <b>\nTown & City' });
  assert.match(body.html, /P\.O\. Box 1 &lt;b&gt;<br>Town &amp; City/);
  assert.ok(!body.html.includes('<b>'));
  assert.match(body.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}\nP\.O\. Box 1 <b>\nTown & City$/);
});

test('the note appears only when given, is escaped and is capped at 600 characters', () => {
  assert.ok(!updateBody([one], { date }).html.includes('From Bailey'));
  const body = updateBody([one], { date, note: `Hello <i>there</i> & ${'x'.repeat(700)}` });
  assert.match(body.html, /From Bailey/);
  assert.match(body.html, /Hello &lt;i&gt;there&lt;\/i&gt; &amp; /);
  assert.ok(!body.html.includes('<i>'));
  assert.ok(!body.html.includes('x'.repeat(601)) && body.html.includes('x'.repeat(100)));
  assert.match(body.text, /From Bailey:\nHello/);
});

test('event title and summary are escaped in the lead and in a compact story', () => {
  const nasty = { ...one, title: '<img src=x>', summary: '"quote" <script>' };
  for (const html of [projectSection('flinstone', [nasty], { lead: true }).html, projectSection('flinstone', [nasty]).html]) {
    assert.ok(!html.includes('<img src=x>') && !html.includes('<script>'));
    assert.match(html, /&lt;img src=x&gt;/);
    assert.match(html, /&quot;quote&quot; &lt;script&gt;/);
  }
});

test('the word count is approximate, rounded to the nearest 10', () => {
  const long = { ...one, summary: 'word '.repeat(450).trim() };
  const [, count] = updateBody([long], { date }).html.match(/>~(\d+) WORDS</);
  assert.equal(Number(count) % 10, 0);
  assert.ok(Number(count) >= 450 && Number(count) < 600);
});

test('the update template declares its optional variables with empty fallbacks and renders without them', () => {
  const optional = ['PREHEADER', 'ISSUE_DATE', 'WORD_COUNT', 'NOTE_HTML', 'INDEX_HTML', 'ADDRESS_HTML', 'ADDRESS_TEXT'];
  assert.deepEqual(requiredKeys(TEMPLATES.update), ['SUBJECT', 'ITEMS_HTML', 'ITEMS_TEXT']);
  for (const key of optional) assert.equal(TEMPLATES.update.variables.find((item) => item.key === key)?.fallback_value, '', key);
  const bare = render(TEMPLATES.update, { SUBJECT: 'S', ITEMS_HTML: '<p>x</p>', ITEMS_TEXT: 'x' }, { rawHtml: ['ITEMS_HTML'] });
  assert.ok(!/\{\{\{(?!RESEND_UNSUBSCRIBE_URL)/.test(bare.html + bare.text));
});

test('a four-project update stays far under Gmail\'s 102 KB clipping size', () => {
  const events = ['flinstone', 'keyquorum', 'qpu', 'homework-central'].map((project) => ({ ...one, project, article, image: picture, id: project }));
  const { html } = updateBody(events, { date, address: 'P.O. Box 1' });
  assert.ok(Buffer.byteLength(html) < 60000, `${Buffer.byteLength(html)} bytes`);
});
