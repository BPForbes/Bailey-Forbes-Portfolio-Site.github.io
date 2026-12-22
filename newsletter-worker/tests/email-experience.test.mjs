import { test } from 'node:test';
import assert from 'node:assert/strict';
import { experienceBody } from '../email/experience.mjs';

const href = 'https://bailey-forbes.com/home/#role-baker-hill-intern';
const added = { id: 'experience:aaaaaaaaaaaa:role-baker-hill-intern:role-added', kind: 'role-added', roleId: 'role-baker-hill-intern', title: 'Software intern', org: 'Baker Hill', when: 'Summer 2024', bullets: ['Built a thing.', 'Shipped it.'], href };
const updated = { id: 'experience:bbbbbbbbbbbb:role-emr-client-project:role-updated', kind: 'role-updated', roleId: 'role-emr-client-project', title: 'EMR project', org: 'Client', when: '2025', bullets: ['A changed bullet.'], changes: { when: true }, href: 'https://bailey-forbes.com/home/#role-emr-client-project' };
const figures = { id: 'experience:cccccccccccc:figures:figures', kind: 'figures', title: 'Figures', figures: [{ label: 'Projects shipped', from: '5', to: '6' }, { label: 'Labs', to: '3' }], href: 'https://bailey-forbes.com/home/#experience' };
const date = new Date(Date.UTC(2026, 11, 7));
const count = (text, part) => text.split(part).length - 1;

test('experience subject: the role title for one event, a count for several', () => {
  assert.equal(experienceBody([added], { date }).subject, 'Experience update: Software intern');
  assert.equal(experienceBody([added, updated, figures], { date }).subject, 'Experience updates: 3 changes');
});

test('experience email: eyebrow, one story per event, links and third-person copy', () => {
  const { html, text } = experienceBody([added, updated, figures], { date });
  assert.match(html, /Experience updates/);
  assert.match(html, /7 DEC 2026/);
  assert.equal(count(html, '<h2 '), 3);
  assert.match(html, /New role/);
  assert.match(html, />Updated</);
  assert.match(html, /Baker Hill &middot;|Baker Hill · Summer 2024/);
  assert.match(html, /Dates: 2025/);
  assert.match(text, /- Projects shipped: 5 → 6\n- Labs: 3/);
  assert.match(text, /A new role on Bailey's experience page\./);
  assert.equal(count(html, 'See it on the site'), 3);
  assert.ok(html.includes(`href="${href}"`) && text.includes(href));
  assert.ok(!html.includes('<script') && !html.includes('<svg'));
});

test('the unsubscribe placeholder, manage link and reason are in html and text', () => {
  const { html, text } = experienceBody([added], { date });
  for (const output of [html, text]) {
    assert.ok(output.includes('{{{RESEND_UNSUBSCRIBE_URL}}}'));
    assert.ok(output.includes('https://bailey-forbes.com/home/#newsletter-form'));
  }
  assert.match(text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}/);
  assert.match(text, /changes to Bailey's experience/);
});

test('the note block exists only with a note, is escaped and is cut at 300 characters', () => {
  assert.ok(!experienceBody([added], { date }).html.includes('From Bailey'));
  assert.ok(!experienceBody([added], { date, note: '   ' }).text.includes('From Bailey'));
  const body = experienceBody([added], { date, note: `Hi <i>there</i> & ${'x'.repeat(400)}` });
  assert.match(body.html, /From Bailey/);
  assert.match(body.html, /Hi &lt;i&gt;there&lt;\/i&gt; &amp; /);
  assert.ok(!body.html.includes('<i>') && !body.html.includes('x'.repeat(301)) && body.html.includes('x'.repeat(100)));
  assert.match(body.text, /^[^\n]*\n\nFrom Bailey:\nHi <i>there/);
});

test('event text is escaped, and braces are stripped so no placeholder can be written', () => {
  const nasty = { ...added, title: '<img src=x> {{{RESEND_UNSUBSCRIBE_URL}}}', org: '"Org" & <b>', bullets: ['<script>alert(1)</script>'] };
  const { html, text, subject } = experienceBody([nasty], { date, note: 'A {{{RESEND_UNSUBSCRIBE_URL}}} B' });
  assert.ok(!html.includes('<img src=x>') && !html.includes('<script') && !html.includes('<b>'));
  assert.match(html, /&lt;img src=x&gt; RESEND_UNSUBSCRIBE_URL/);
  assert.equal(count(html, '{{{'), count(text, '{{{'));
  assert.equal(count(text, '{{{'), 1, 'only the footer placeholder');
  assert.ok(!subject.includes('{'));
});

test('the postal address and the résumé link appear only when asked for', () => {
  const plain = experienceBody([added], { date });
  assert.ok(!plain.html.includes('P.O. Box') && !plain.html.includes('Résumé (PDF)') && !plain.text.includes('résumé'));
  const body = experienceBody([added], { date, address: 'P.O. Box 1 <b>\nTown & City', resume: true });
  assert.match(body.html, /P\.O\. Box 1 &lt;b&gt;, Town &amp; City/);
  assert.match(body.text, /Unsubscribe: \{\{\{RESEND_UNSUBSCRIBE_URL\}\}\}\nP\.O\. Box 1 <b>\nTown & City$/);
  assert.match(body.html, /Résumé \(PDF\)/);
  assert.match(body.text, /https:\/\/bailey-forbes\.com\/bailey-forbes-resume\.pdf/);
});

test('events past the sixth are one line each, with title, kind and link', () => {
  const many = Array.from({ length: 8 }, (_, i) => ({ ...added, title: `Role ${i}`, href: `https://bailey-forbes.com/home/#role-${i}` }));
  const { html, text } = experienceBody(many, { date });
  assert.equal(count(html, '<h2 '), 6);
  assert.equal(count(html, '<li '), 6 * 2 + 2, 'two bullets per full story, one row per other event');
  assert.match(html, /Also changed:/);
  assert.ok(html.includes('href="https://bailey-forbes.com/home/#role-7"') && text.includes('- New role: Role 7\n  https://bailey-forbes.com/home/#role-7'));
  assert.ok(!experienceBody(many.slice(0, 6), { date }).html.includes('Also changed'));
});

test('fifty events stay far below the 100 KB email size limit', () => {
  const many = Array.from({ length: 50 }, (_, i) => ({ ...added, id: `experience:${String(i).padStart(12, '0')}:role-x:role-added`, bullets: ['Built and shipped a thing, in a sentence of ordinary length.', 'Another point of the same size.'] }));
  const { html, text } = experienceBody(many, { date });
  assert.ok(html.length < 60 * 1024, `html is ${html.length} bytes`);
  assert.ok(text.length < 100 * 1024);
});
