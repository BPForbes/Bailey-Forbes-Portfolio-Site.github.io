import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, render } from '../templates.mjs';
import { transactionalChecks } from './email-test-helpers.mjs';

transactionalChecks('message', { MESSAGE: 'Hello' }, 0);

test('message keeps its subject and alias', () => {
  assert.equal(TEMPLATES.message.subject, 'Message from bailey-forbes.com');
  assert.equal(TEMPLATES.message.alias, 'newsletter-message');
});

test('message shows the heading, the message in one pre-line block, the sign-off and no button', () => {
  const { html, text } = render(TEMPLATES.message, { MESSAGE: 'Line one\nLine two', HEADING: 'Hi' });
  assert.match(html, /<h1 [^>]*>Hi<\/h1>/);
  assert.match(html, /white-space:pre-line;[^>]*>Line one\nLine two<\/p>/);
  assert.match(html, /font-size:17px[^>]*font-weight:600[^>]*>Bailey<\/p>/);
  assert.ok(!html.includes('class="tx-on-action'));
  assert.ok(text.endsWith('Sent from bailey-forbes.com.'));
  assert.ok(text.includes('Line one\nLine two\n\nBailey\n'));
  assert.ok(render(TEMPLATES.message, { MESSAGE: 'x' }).html.includes('>A message from bailey-forbes.com</h1>'));
});
