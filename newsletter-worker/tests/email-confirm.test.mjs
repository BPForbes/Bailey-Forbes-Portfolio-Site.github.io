import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, render } from '../templates.mjs';
import { plain, transactionalChecks } from './email-test-helpers.mjs';

// The sentence as the email read before the restyle (commit 442b2fb), word for word.
const OLD_ASK = 'Someone, hopefully you, asked to get emails from bailey-forbes.com about releases of every one of Bailey Forbes\'s projects.';
const required = { CONFIRM_URL: 'https://x.test/c?t=a&b=1' };

transactionalChecks('confirm', required, 1);

test('confirm keeps its subject and alias', () => {
  assert.equal(TEMPLATES.confirm.subject, 'Confirm your subscription to Bailey Forbes updates');
  assert.equal(TEMPLATES.confirm.alias, 'newsletter-confirm');
});

test('confirm without UPDATES reads exactly as before', () => {
  const { html, text } = render(TEMPLATES.confirm, required);
  assert.ok(text.includes(OLD_ASK));
  assert.ok(plain(html).includes(OLD_ASK));
  assert.ok(text.includes('Confirm subscription: https://x.test/c?t=a&b=1'));
  assert.match(html, /href="https:\/\/x\.test\/c\?t=a&amp;b=1">Confirm subscription<\/a>/);
  assert.ok(plain(html).includes('The link works for 48 hours.'));
  assert.ok(plain(html).includes('If this was not you, ignore this email. Your address is not stored, and nothing is sent unless it is confirmed.'));
});

test('confirm prints the plain URL in 12px mono that breaks anywhere', () => {
  const { html } = render(TEMPLATES.confirm, required);
  assert.match(html, /font-family:'IBM Plex Mono'[^"]*font-size:12px[^"]*word-break:break-all[^>]*>https:\/\/x\.test\/c\?t=a&amp;b=1</);
});

test('confirm takes UPDATES, and PROJECTS stays declared but unused', () => {
  const { html } = render(TEMPLATES.confirm, { ...required, UPDATES: 'releases of QPU', PROJECTS: 'ignored' });
  assert.ok(plain(html).includes('about releases of QPU.'));
  assert.ok(!html.includes('ignored'));
  assert.deepEqual(TEMPLATES.confirm.variables.map((item) => item.key), ['CONFIRM_URL', 'PROJECTS', 'UPDATES', 'CHOICE_HTML', 'CHOICE_TEXT']);
});
