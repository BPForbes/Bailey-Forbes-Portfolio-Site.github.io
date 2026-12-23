import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TEMPLATES, render } from '../templates.mjs';
import { MARK_URL, MARK_URL_LIGHT } from '../email/tokens.mjs';

/** HTML to its visible text, enough to compare sentences. */
export const plain = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');
const count = (text, needle) => text.split(needle).length - 1;

/**
 * The checks every transactional email must pass: renders, escapes, mark, button count,
 * transactional footer and a plain text that opens with the preheader.
 */
export function transactionalChecks(name, required, buttons) {
  test(`${name}: renders with its required variables and no placeholder is left`, () => {
    const { html, text } = render(TEMPLATES[name], required);
    assert.match(html, /^<!doctype html>/);
    for (const output of [html, text]) assert.ok(!/\{\{\{/.test(output), 'no placeholder left');
  });

  test(`${name}: escapes variable values in HTML and not in text`, () => {
    const all = { ...required, MESSAGE: '<b>"&"</b>', HEADING: '<i>H</i>', UPDATES: '<u>x</u>' };
    const declared = new Set(TEMPLATES[name].variables.map((item) => item.key));
    const { html, text } = render(TEMPLATES[name], Object.fromEntries(Object.entries(all).filter(([key]) => declared.has(key))));
    assert.ok(!/<b>|<i>H|<u>x/.test(html));
    assert.ok(html.includes('&lt;') && text.includes('<'));
  });

  test(`${name}: carries the PNG mark at 40x40 with an alt and no SVG`, () => {
    const { html } = render(TEMPLATES[name], required);
    for (const [url, tone] of [[MARK_URL_LIGHT, 'light'], [MARK_URL, 'dark']]) {
      assert.match(html, new RegExp(`<img class="mark-${tone}" src="${url.replaceAll('.', '\\.')}" width="40" height="40" alt="[^"]+"`));
    }
    assert.ok(!html.includes('<svg') && !html.includes('.svg'));
  });

  test(`${name}: has exactly ${buttons} primary button`, () => {
    assert.equal(count(render(TEMPLATES[name], required).html, 'class="btn-cell'), buttons);
  });

  test(`${name}: has the transactional footer, one h1 and no h2`, () => {
    const { html, text } = render(TEMPLATES[name], required);
    for (const output of [html, text]) assert.ok(!output.includes('RESEND_UNSUBSCRIBE_URL') && !/>Unsubscribe</.test(output));
    assert.match(html, />Portfolio<\/a>/);
    assert.match(text, /Portfolio: https:\/\/bailey-forbes\.com\/home\//);
    assert.equal(count(html, '<h1 '), 1);
    assert.equal(count(html, '<h2'), 0);
  });

  test(`${name}: the plain text opens with the hidden preheader`, () => {
    const { html, text } = render(TEMPLATES[name], required);
    assert.ok(html.includes('mso-hide:all') && html.includes(text.split('\n')[0].replace(/&/g, '&amp;')));
  });
}
