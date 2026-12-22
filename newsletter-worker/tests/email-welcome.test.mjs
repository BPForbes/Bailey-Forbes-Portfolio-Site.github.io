import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, render } from '../templates.mjs';
import { plain, transactionalChecks } from './email-test-helpers.mjs';

// The sentences as the email reads now; the tail was reworded so it fits every kind of update.
const NEW_ASK = 'Thanks for confirming. You will get an email from bailey-forbes.com about releases of every one of Bailey Forbes\'s projects. Emails go out only when something changes, never on a schedule.';
const OLD_FILTER = 'That link opens your newsletter choice on the site, where you can change the topics, projects and roles you get or remove your address. It works for 30 days.';
const required = { PREFERENCES_URL: 'https://x.test/p?t=a&b=1' };

transactionalChecks('welcome', required, 1);

test('welcome keeps its subject and alias', () => {
  assert.equal(TEMPLATES.welcome.subject, 'You are subscribed to Bailey Forbes updates');
  assert.equal(TEMPLATES.welcome.alias, 'newsletter-welcome');
});

test('welcome without UPDATES names every project', () => {
  const { html, text } = render(TEMPLATES.welcome, required);
  for (const output of [text, plain(html)]) {
    assert.ok(output.includes(NEW_ASK));
    assert.ok(output.includes(OLD_FILTER));
    assert.ok(output.includes('Every update has a link to unsubscribe.'));
  }
  assert.match(html, /href="https:\/\/x\.test\/p\?t=a&amp;b=1">Change what you get<\/a>/);
  assert.match(html, /<a [^>]*href="https:\/\/bailey-forbes\.com\/home\/">bailey-forbes\.com<\/a> about releases of/);
});

test('welcome takes UPDATES, and PROJECTS stays declared but unused', () => {
  const { html, text } = render(TEMPLATES.welcome, { ...required, UPDATES: 'releases of QPU', PROJECTS: 'ignored' });
  assert.ok(plain(html).includes('about releases of QPU. Emails go out'));
  assert.ok(text.includes('about releases of QPU. Emails go out'));
  assert.ok(!html.includes('ignored'));
  assert.deepEqual(TEMPLATES.welcome.variables.map((item) => item.key), ['PREFERENCES_URL', 'PROJECTS', 'UPDATES', 'CHOICE_HTML', 'CHOICE_TEXT']);
});
